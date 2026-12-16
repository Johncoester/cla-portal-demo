#!/bin/sh
# JN-CRM-TEMPLATES-2. Scratch Postgres only. Does not connect to hosted TEST or production.
set -eu
ROOT=$(CDPATH= cd -- "$(dirname "$0")/.." && pwd)
BIN=""
for c in /usr/lib/postgresql/16/bin /usr/lib/postgresql/17/bin; do
  if [ -x "$c/initdb" ]; then BIN=$c; break; fi
done
if [ -z "$BIN" ]; then echo "postgresql 16 or 17 is required"; exit 1; fi
PGDATA=$(mktemp -d /tmp/cla-tpl-bulk-sql.XXXXXX)
PORT=55441
cleanup() { "$BIN/pg_ctl" -D "$PGDATA" stop -m immediate >/dev/null 2>&1 || true; rm -rf "$PGDATA"; }
trap cleanup EXIT
"$BIN/initdb" -D "$PGDATA" --auth=trust --username=postgres >/tmp/cla-tpl-bulk-init.log
"$BIN/pg_ctl" -D "$PGDATA" -o "-p $PORT -k /tmp -c listen_addresses=" -l /tmp/cla-tpl-bulk-pg.log start >/dev/null
"$BIN/createdb" -h /tmp -p "$PORT" -U postgres cla_tpl_bulk
PSQL="$BIN/psql -h /tmp -p $PORT -U postgres -d cla_tpl_bulk -v ON_ERROR_STOP=1"
OWNER='11111111-1111-4111-8111-111111111111'
OTHER='22222222-2222-4222-8222-222222222222'
ADMIN='33333333-3333-4333-8333-333333333333'
PROC='44444444-4444-4444-8444-444444444444'
$PSQL << 'SQL'
create schema if not exists auth;
create schema if not exists private;
create schema if not exists extensions;
do $$ begin
  if not exists (select 1 from pg_roles where rolname = 'authenticated') then create role authenticated; end if;
  if not exists (select 1 from pg_roles where rolname = 'anon') then create role anon; end if;
end $$;
create function auth.uid() returns uuid language sql stable as $$
  select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
grant execute on function auth.uid() to authenticated, anon;
create table public.profiles (
  id uuid primary key, email text, is_admin boolean not null default false, role text, status text not null default 'active');
create function private.effective_uid() returns uuid language sql stable security definer set search_path = public as $$
  select auth.uid() $$;
create function private.crm_user() returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.profiles p where p.id = auth.uid() and p.status = 'active') $$;
create function private.crm_editor() returns boolean language sql stable security definer set search_path = public as $$
  select private.crm_user() and exists (
    select 1 from public.profiles p where p.id = auth.uid() and (p.is_admin or p.role in ('Sales Person', 'Sales Team'))) $$;
create function private.is_admin() returns boolean language sql stable security definer set search_path = public as $$
  select coalesce((select p.is_admin from public.profiles p where p.id = auth.uid()), false) $$;
create function private.crm_html_safe(t text) returns boolean language sql immutable as $$ select true $$;
create function private.crm_template_visible(p_id uuid) returns boolean language sql stable as $$ select true $$;
create table public.crm_email_aliases (user_id uuid, email text, retired_at timestamptz);
create function private.crm_email_guard() returns trigger language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'DELETE' then raise exception 'Email templates, folders, files and signatures are never deleted (retire or detach instead).' using errcode = 'P0001'; end if;
  if tg_op = 'UPDATE' and tg_table_name = 'crm_email_templates' then
    new.modified_by := coalesce(private.effective_uid(), new.modified_by);
    if new.module is distinct from old.module then raise exception 'A template stays tied to its module; use Save As to make one for another module.' using errcode = 'P0001'; end if;
  end if;
  return new;
end $$;
create function private.crm_emails_guard() returns trigger language plpgsql security definer set search_path = public as $$
begin
  if tg_op <> 'INSERT' then raise exception 'A saved email is never changed or deleted (and never sent).' using errcode = 'P0001'; end if;
  new.created_by := coalesce(private.effective_uid(), new.created_by);
  return new;
end $$;
create table public.crm_email_folders (id uuid primary key default gen_random_uuid(), name text not null, modified_by uuid, modified_at timestamptz, created_by uuid, created_at timestamptz);
create table public.crm_email_templates (
  id uuid primary key default gen_random_uuid(), name text not null, module text not null, folder_id uuid, personal_owner uuid,
  subject text not null, kind text not null default 'html', body text not null default '', blocks jsonb not null default '[]',
  page_bg text not null default '', status text not null default 'active', retired_at timestamptz, retired_by uuid,
  created_by uuid, created_at timestamptz not null default now(), modified_by uuid, modified_at timestamptz not null default now());
create table public.crm_attachments (id uuid primary key default gen_random_uuid(), entity text, entity_id uuid, name text);
create table public.crm_email_template_files (
  template_id uuid not null references public.crm_email_templates (id),
  attachment_id uuid not null references public.crm_attachments (id),
  attached_by uuid, attached_at timestamptz not null default now(), detached_at timestamptz, detached_by uuid,
  primary key (template_id, attachment_id));
create table public.crm_email_favorites (
  user_id uuid not null, template_id uuid not null references public.crm_email_templates (id),
  "on" boolean not null default true, modified_at timestamptz not null default now(), primary key (user_id, template_id));
create table public.crm_emails (
  id uuid primary key default gen_random_uuid(), entity text not null, entity_id uuid not null,
  from_email text not null, to_emails text[] not null, cc_emails text[] not null default '{}', bcc_emails text[] not null default '{}',
  subject text not null, body_html text not null default '', status text not null, scheduled_at timestamptz,
  template_id uuid references public.crm_email_templates (id), created_by uuid not null, created_at timestamptz not null default now());
create trigger crm_email_folders_guard before insert or update or delete on public.crm_email_folders for each row execute function private.crm_email_guard();
create trigger crm_email_templates_guard before insert or update or delete on public.crm_email_templates for each row execute function private.crm_email_guard();
create trigger crm_email_template_files_guard before insert or update or delete on public.crm_email_template_files for each row execute function private.crm_email_guard();
create trigger crm_email_favorites_guard before insert or update or delete on public.crm_email_favorites for each row execute function private.crm_email_guard();
create trigger crm_emails_guard before insert or update or delete on public.crm_emails for each row execute function private.crm_emails_guard();
alter table public.crm_email_templates enable row level security;
alter table public.crm_email_folders enable row level security;
grant select, insert, update on public.crm_email_templates to authenticated;
grant select on public.crm_email_folders to authenticated;
create policy crm_email_templates_read on public.crm_email_templates for select to authenticated
  using (private.crm_user() and (personal_owner is null or personal_owner = auth.uid()));
create policy crm_email_templates_update on public.crm_email_templates for update to authenticated
  using (private.crm_editor() and (personal_owner is null or personal_owner = auth.uid()) and (created_by = auth.uid() or private.is_admin()))
  with check (private.crm_editor() and (personal_owner is null or personal_owner = auth.uid()));
insert into public.profiles (id, email, is_admin, role) values
  ('11111111-1111-4111-8111-111111111111', 'sam.demo@example.test', false, 'Sales Person'),
  ('22222222-2222-4222-8222-222222222222', 'other.demo@example.test', false, 'Sales Person'),
  ('33333333-3333-4333-8333-333333333333', 'admin.demo@example.test', true, 'Super admin'),
  ('44444444-4444-4444-8444-444444444444', 'pat.demo@example.test', false, 'Processor');
insert into public.crm_email_folders (id, name) values ('55555555-5555-4555-8555-555555555555', 'Events / Training');
insert into public.crm_email_templates (id, name, module, folder_id, subject, created_by) values
  ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'Mine', 'lead', '55555555-5555-4555-8555-555555555555', 'Hello', '11111111-1111-4111-8111-111111111111'),
  ('bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', 'Theirs', 'contact', '55555555-5555-4555-8555-555555555555', 'Hi', '22222222-2222-4222-8222-222222222222'),
  ('cccccccc-cccc-4ccc-8ccc-cccccccccccc', 'Processor note', 'lead', '55555555-5555-4555-8555-555555555555', 'Note', '44444444-4444-4444-8444-444444444444');
insert into public.crm_attachments (id, entity, entity_id, name) values
  ('dddddddd-dddd-4ddd-8ddd-dddddddddddd', 'template', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'Flyer.pdf');
insert into public.crm_email_template_files (template_id, attachment_id) values
  ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'dddddddd-dddd-4ddd-8ddd-dddddddddddd');
insert into public.crm_email_favorites (user_id, template_id) values
  ('11111111-1111-4111-8111-111111111111', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa');
insert into public.crm_emails (entity, entity_id, from_email, to_emails, subject, status, template_id, created_by) values
  ('lead', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'sam.demo@example.test', array['a@example.test'], 'Draft', 'drafted', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', '11111111-1111-4111-8111-111111111111');
SQL
NOGRANT=$($PSQL -tAc "select has_table_privilege('authenticated', 'public.crm_email_templates', 'DELETE')")
set +e
BEFORE=$($PSQL -c "delete from public.crm_email_templates where id = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';" 2>&1)
set -e
echo "$BEFORE" | grep -q "never deleted" && echo "ok delete is refused before the migration" || { echo "FAIL delete is refused before the migration"; echo "$BEFORE"; exit 1; }
check_early() { if [ "$1" = "$2" ]; then echo "ok $3"; else echo "FAIL $3"; echo "  got: $1"; exit 1; fi; }
check_early "$NOGRANT" "f" "authenticated has no delete grant yet"
$PSQL -f "$ROOT/supabase/migrations/20261215233000_crm_email_template_bulk_delete.sql" >/dev/null
QUAL=$($PSQL -tAc "select qual from pg_policies where policyname = 'crm_email_templates_delete'")
UPD=$($PSQL -tAc "select qual from pg_policies where policyname = 'crm_email_templates_update'")
GRANT=$($PSQL -tAc "select has_table_privilege('authenticated', 'public.crm_email_templates', 'DELETE')")
ANON=$($PSQL -tAc "select has_table_privilege('anon', 'public.crm_email_templates', 'DELETE')")
$PSQL -c "select set_config('request.jwt.claim.sub', '$OTHER', false); set role authenticated; delete from public.crm_email_templates where id = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';" >/dev/null
$PSQL -c "reset role" >/dev/null
LEFT=$($PSQL -tAc "select count(*) from public.crm_email_templates where id = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';")
THEIRS=$($PSQL -tAc "select count(*) from public.crm_email_templates where id = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';")
$PSQL -c "select set_config('request.jwt.claim.sub', '$PROC', false); set role authenticated; delete from public.crm_email_templates where id = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc';" >/dev/null
$PSQL -c "reset role" >/dev/null
PROCLEFT=$($PSQL -tAc "select count(*) from public.crm_email_templates where id = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc';")
$PSQL -c "select set_config('request.jwt.claim.sub', '$OWNER', false); set role authenticated; delete from public.crm_email_templates where id = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';" >/dev/null
$PSQL -c "reset role" >/dev/null
GONE=$($PSQL -tAc "select count(*) from public.crm_email_templates where id = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';")
LINKS=$($PSQL -tAc "select count(*) from public.crm_email_template_files where template_id = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';")
FAVS=$($PSQL -tAc "select count(*) from public.crm_email_favorites where template_id = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';")
FILE=$($PSQL -tAc "select count(*) from public.crm_attachments where id = 'dddddddd-dddd-4ddd-8ddd-dddddddddddd';")
EMAIL=$($PSQL -tAc "select count(*) from public.crm_emails where template_id is null and subject = 'Draft';")
EMAILGONE=$($PSQL -tAc "select count(*) from public.crm_emails where subject = 'Draft';")
$PSQL -c "select set_config('request.jwt.claim.sub', '$ADMIN', false); set role authenticated; delete from public.crm_email_templates where id = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';" >/dev/null
$PSQL -c "reset role" >/dev/null
ADMINDEL=$($PSQL -tAc "select count(*) from public.crm_email_templates where id = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';")
set +e
FOLDER=$($PSQL -c "delete from public.crm_email_folders where name = 'Events / Training';" 2>&1)
$PSQL -c "select set_config('request.jwt.claim.sub', '', false); reset role; insert into public.crm_email_templates (id, name, module, subject, created_by) values ('eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee', 'Keep', 'lead', 'Stay', '$OWNER'); insert into public.crm_attachments (id, entity, entity_id, name) values ('ffffffff-ffff-4fff-8fff-ffffffffffff', 'template', 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee', 'Keep.pdf'); insert into public.crm_email_template_files (template_id, attachment_id) values ('eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee', 'ffffffff-ffff-4fff-8fff-ffffffffffff');" >/dev/null
FILEDEL=$($PSQL -c "delete from public.crm_email_template_files where attachment_id = 'ffffffff-ffff-4fff-8fff-ffffffffffff';" 2>&1)
set -e
$PSQL -f "$ROOT/supabase/rollbacks/20261215233000_crm_email_template_bulk_delete.sql" >/dev/null
AFTERPOL=$($PSQL -tAc "select count(*) from pg_policies where policyname = 'crm_email_templates_delete'")
set +e
AGAIN=$($PSQL -c "delete from public.crm_email_templates where id = 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee';" 2>&1)
set -e
$PSQL -f "$ROOT/supabase/migrations/20261215233000_crm_email_template_bulk_delete.sql" >/dev/null
$PSQL -c "delete from public.crm_email_templates where id = 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee';" >/dev/null
REDEL=$($PSQL -tAc "select count(*) from public.crm_email_templates where id = 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee';")
fail=0
check() { if [ "$1" = "$2" ]; then echo "ok $3"; else echo "FAIL $3"; echo "  got: $1"; fail=1; fi; }
check "$QUAL" "$UPD" "the delete policy copies the update check"
check "$GRANT" "t" "authenticated may delete a template"
check "$ANON" "f" "anon may not delete a template"
check "$LEFT" "1" "someone else cannot delete your template"
check "$THEIRS" "1" "a sales person cannot delete a template they did not make"
check "$PROCLEFT" "1" "a processor cannot delete a template"
check "$GONE" "0" "the owner can delete their template"
check "$LINKS" "0" "the file link goes with the template"
check "$FAVS" "0" "the favorite goes with the template"
check "$FILE" "1" "the stored file stays"
check "$EMAIL" "1" "the drafted email stays and its template link is cleared"
check "$EMAILGONE" "1" "the drafted email itself is not deleted"
check "$ADMINDEL" "0" "an admin can delete someone else's template"
echo "$FOLDER" | grep -q "never deleted on their own" && echo "ok a folder still cannot be deleted" || { echo "FAIL a folder still cannot be deleted"; echo "$FOLDER"; fail=1; }
echo "$FILEDEL" | grep -q "never deleted on their own" && echo "ok a file link cannot be deleted on its own" || { echo "FAIL a file link cannot be deleted on its own"; echo "$FILEDEL"; fail=1; }
check "$AFTERPOL" "0" "rollback removes the delete policy"
echo "$AGAIN" | grep -q "never deleted" && echo "ok rollback refuses a template delete again" || { echo "FAIL rollback refuses a template delete again"; echo "$AGAIN"; fail=1; }
check "$REDEL" "0" "the migration can be applied again after rollback"
if [ "$fail" -ne 0 ]; then exit 1; fi
echo "crm template bulk delete sql passed"
