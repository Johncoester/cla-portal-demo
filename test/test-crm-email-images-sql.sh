#!/bin/bash
# JN-CRM-SIGNATURE-IMG / JN-CRM-TEMPLATE-IMG. Checks the crm-email-images bucket and its policies under real roles
# on a disposable local Postgres with a small storage schema stub. Does not connect to TEST or production. Fake data only.
# Run: bash test/test-crm-email-images-sql.sh
set -uo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
BIN="${PG_BIN:-$(ls -d /usr/lib/postgresql/*/bin 2>/dev/null | sort -V | tail -1)}"
[ -n "$BIN" ] || { echo "FAIL no local Postgres found"; exit 1; }
DATA="$(mktemp -d "${TMPDIR:-/tmp}/cla-crmimg-XXXXXX")"
PORT=$(( 56000 + RANDOM % 4000 ))
cleanup() { "$BIN/pg_ctl" -D "$DATA/db" -m immediate -w stop >/dev/null 2>&1 || true; rm -rf "$DATA"; }
trap cleanup EXIT
"$BIN/initdb" -D "$DATA/db" --username=postgres --auth=trust --no-instructions >/dev/null || { echo "FAIL initdb"; exit 1; }
"$BIN/pg_ctl" -D "$DATA/db" -o "-p $PORT -k $DATA -c listen_addresses='' -c fsync=off" -l "$DATA/server.log" -w start >/dev/null || { echo "FAIL pg_ctl"; exit 1; }
export PGHOST="$DATA" PGPORT="$PORT" PGUSER=postgres PGDATABASE=postgres
MIG="$ROOT/supabase/migrations/20261229150000_crm_email_images.sql"
RB="$ROOT/supabase/rollbacks/20261229150000_crm_email_images.sql"
BASE="$ROOT/supabase/migrations/20261105222930_crm_email_templates.sql"
fail=0
ok() { if [ "$1" = "$2" ]; then echo "ok $3"; else echo "FAIL $3 (got '$1', want '$2')"; fail=1; fi; }
like() { case "$1" in *"$2"*) echo "ok $3";; *) echo "FAIL $3 (got '$1', want '$2')"; fail=1;; esac; }
run() { psql -X -q -v ON_ERROR_STOP=1 "$@"; }
val() { psql -X -q -tA -v ON_ERROR_STOP=1 -c "$1"; }
# as ROLE UID SQL [OPERATION]: runs SQL as that role and login under a Storage operation, commits, prints the result or the error
as() { psql -X -q -tA -v ON_ERROR_STOP=1 2>&1 <<SQL | grep -v '^$' | head -1
begin;
select set_config('request.jwt.claim.sub', '$2', true) \g /dev/null
select set_config('storage.allow_delete_query', 'true', true) \g /dev/null
select set_config('storage.operation', '${4-storage.object.upload}', true) \g /dev/null
set local role $1;
$3;
commit;
SQL
}
A=aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa
B=bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb
OUT=cccccccc-cccc-4ccc-8ccc-cccccccccccc
F1=11111111-1111-4111-8111-111111111111
F2=22222222-2222-4222-8222-222222222222
ins() { echo "insert into storage.objects (bucket_id, name) values ('${2:-crm-email-images}', '$1') returning 'inserted'"; }
upd() { echo "with u as (update storage.objects set $2 where name = '$1' returning 1) select count(*) from u"; }
del() { echo "with d as (delete from storage.objects where name = '$1' returning 1) select count(*) from d"; }

run >/dev/null <<SQL || { echo "FAIL setup"; exit 1; }
create role anon nologin; create role authenticated nologin;
create schema auth; create schema private; create schema storage;
create function auth.uid() returns uuid language sql stable as \$\$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid \$\$;
create table public.profiles (id uuid primary key, crm boolean not null);
insert into public.profiles values ('$A', true), ('$B', true), ('$OUT', false);
create function private.crm_user() returns boolean language sql stable security definer set search_path = public as \$\$
  select coalesce((select crm from public.profiles where id = auth.uid()), false) \$\$;
create table storage.buckets (id text primary key, name text not null unique, public boolean default false, file_size_limit bigint, allowed_mime_types text[]);
create table storage.objects (id uuid primary key default gen_random_uuid(), bucket_id text references storage.buckets (id), name text, metadata jsonb, unique (bucket_id, name));
create function storage.foldername(name text) returns text[] language plpgsql immutable as \$\$
declare _parts text[]; begin select string_to_array(name, '/') into _parts; return _parts[1:array_length(_parts, 1) - 1]; end \$\$;
-- same guard hosted Storage has (supabase/storage 0055-prevent-direct-deletes)
create function storage.protect_delete() returns trigger language plpgsql as \$\$
begin if coalesce(current_setting('storage.allow_delete_query', true), 'false') != 'true' then
  raise exception 'Direct deletion from storage tables is not allowed.' using errcode = '42501'; end if; return null; end \$\$;
create trigger protect_buckets_delete before delete on storage.buckets for each statement execute function storage.protect_delete();
create trigger protect_objects_delete before delete on storage.objects for each statement execute function storage.protect_delete();
create function storage.operation() returns text language plpgsql stable as \$\$ begin return current_setting('storage.operation', true); end \$\$;
alter table storage.objects enable row level security;
grant usage on schema auth, private, storage to anon, authenticated;
grant all on storage.objects to anon, authenticated;
insert into storage.buckets (id, name) values ('other', 'other');
create policy other_read on storage.objects for select to authenticated using (bucket_id = 'other');
create policy other_update on storage.objects for update to authenticated using (bucket_id = 'other') with check (bucket_id = 'other');
SQL
# the real limits and HTML check, taken from the original CRM templates migration
{ sed -n '/^create or replace function private.crm_html_safe/,/\$\$;$/p' "$BASE"
  sed -n '/^create table if not exists public.crm_email_folders/,/);$/p' "$BASE"
  sed -n '/^create table if not exists public.crm_email_templates/,/crm_email_templates_folder/p' "$BASE"
  grep '^alter table public.crm_email_templates add constraint crm_email_templates_safe' "$BASE"
  sed -n '/^create table if not exists public.crm_user_signatures/,/);$/p' "$BASE"; } | run >/dev/null || { echo "FAIL base tables"; exit 1; }

SNAP="select md5(coalesce((select string_agg(policyname||cmd||roles::text||coalesce(qual,'')||coalesce(with_check,''), '|' order by policyname) from pg_policies), '') || (select string_agg(b::text, '|' order by id) from storage.buckets b))"
KEEP="select md5((select string_agg(conname||pg_get_constraintdef(oid), '|' order by conname) from pg_constraint where connamespace = 'public'::regnamespace) || pg_get_functiondef('private.crm_html_safe(text)'::regprocedure))"
BEFORE="$(val "$SNAP")"; KEPT="$(val "$KEEP")"

like "$(run -f "$MIG" 2>&1)" "drift: storage.allow_any_operation(text[]) is missing" "migration stops clearly without the operation helper"
ok "$(val "$SNAP")" "$BEFORE" "a stopped migration changes nothing"
# same behavior as supabase/storage 0058-operation-ergonomics
run >/dev/null <<'SQL' || { echo "FAIL helper stub"; exit 1; }
create function storage.allow_any_operation(expected_operations text[]) returns boolean language sql stable as $$
  select exists (select 1 from unnest(expected_operations) as e
    where e is not null and e <> '' and regexp_replace(storage.operation(), '^storage\.', '') = regexp_replace(e, '^storage\.', '')) $$;
SQL
run -f "$MIG" >/dev/null || { echo "FAIL migration did not apply"; exit 1; }
AFTER="$(val "$SNAP")"
run -f "$MIG" >/dev/null 2>&1; ok "$?" "0" "migration applies twice"
ok "$(val "$SNAP")" "$AFTER" "second apply changes nothing"
ok "$(val "$KEEP")" "$KEPT" "signature and template limits and crm_html_safe are unchanged"

ok "$(val "select public::text||' '||file_size_limit||' '||array_to_string(allowed_mime_types, ',') from storage.buckets where id='crm-email-images'")" "true 2097152 image/png,image/jpeg,image/gif,image/webp" "bucket is public, 2 MB, PNG/JPEG/GIF/WebP only"
# Storage enforces these two columns on upload. This applies the stored values the same way.
accepts() { val "select case when $1 > file_size_limit then 'too large' when not ('$2' = any(allowed_mime_types)) then 'wrong type' else 'accepted' end from storage.buckets where id='crm-email-images'"; }
ok "$(accepts 2097152 image/png)" "accepted" "a 2 MB PNG is accepted"
ok "$(accepts 2097153 image/png)" "too large" "one byte over 2 MB is refused"
ok "$(accepts 100 image/svg+xml)" "wrong type" "SVG is refused"
ok "$(accepts 100 application/pdf)" "wrong type" "PDF is refused"
ok "$(accepts 100 text/html)" "wrong type" "HTML is refused"

ok "$(as authenticated $A "$(ins $A/$F1.png)")" "inserted" "user A uploads into their own folder"
ok "$(as authenticated $B "$(ins $B/$F1.jpg)")" "inserted" "user B uploads into their own folder"
like "$(as authenticated $A "$(ins $B/$F2.png)")" "row-level security" "user A cannot insert into user B's folder"
ok "$(as authenticated $A "$(upd $B/$F1.jpg "metadata = '{}'")")" "0" "user A cannot overwrite user B's image"
like "$(as authenticated $A "insert into storage.objects (bucket_id, name) values ('crm-email-images', '$B/$F1.jpg') on conflict (bucket_id, name) do update set metadata = '{}'")" "row-level security" "user A cannot upsert over user B's image"
ok "$(as authenticated $A "$(del $B/$F1.jpg)")" "0" "user A cannot delete user B's image"
like "$(as authenticated $A "$(upd $A/$F1.png "name = '$B/$F2.png'")")" "row-level security" "user A cannot rename an image into user B's folder"
ok "$(as authenticated $A "select count(*) from storage.objects where bucket_id='crm-email-images'" storage.object.list)" "1" "user A lists only their own images"
like "$(as anon '' "$(ins $A/$F2.png)")" "row-level security" "anon cannot upload"
like "$(as anon $A "$(ins $A/$F2.png)")" "row-level security" "anon cannot upload even with a user id claim"
ok "$(as anon '' "select count(*) from storage.objects")" "0" "anon cannot list images"
ok "$(as anon '' "$(del $A/$F1.png)")" "0" "anon cannot delete"
like "$(as authenticated $OUT "$(ins $OUT/$F1.png)")" "row-level security" "a login without CRM access cannot upload"
like "$(as authenticated $A "$(ins $A/$F2.png other)")" "row-level security" "the policy opens no other bucket"
like "$(as authenticated $A "$(ins $F2.png)")" "row-level security" "no upload at the bucket root"
like "$(as authenticated $A "$(ins $A/logo.png)")" "row-level security" "a guessable file name is refused"
like "$(as authenticated $A "$(ins $A/$F2.svg)")" "row-level security" "an .svg name is refused"
like "$(as authenticated $A "$(ins $A/x/$F2.png)")" "row-level security" "a nested path is refused"
ups() { echo "insert into storage.objects (bucket_id, name, metadata) values ('crm-email-images', '$1', '$2') on conflict (bucket_id, name) do update set metadata = excluded.metadata returning 'upserted'"; }
SVG='{"mimetype":"image/svg+xml"}'; PDF='{"mimetype":"application/pdf","size":5242880}'
val "insert into storage.objects (bucket_id, name, metadata) values ('other', 'private/doc.pdf', '$PDF')" >/dev/null
# copy and move skip Storage's type and size limits, so every such write is refused
like "$(as authenticated $A "insert into storage.objects (bucket_id, name, metadata) select bucket_id, '$A/$F2.png', '$SVG' from storage.objects where name = '$A/$F1.png'" storage.object.copy)" "row-level security" "copy inside the bucket with a new type is refused"
like "$(as authenticated $A "$(ups $A/$F1.png "$SVG")" storage.object.copy)" "row-level security" "overwriting copy inside the bucket is refused"
like "$(as authenticated $A "$(upd $A/$F1.png "metadata = '$SVG'")" storage.object.copy)" "row-level security" "a copy that updates an existing image is refused"
like "$(as authenticated $A "$(upd $A/$F1.png "name = '$A/$F2.png'")" storage.object.move)" "row-level security" "move inside the bucket is refused"
like "$(as authenticated $A "insert into storage.objects (bucket_id, name, metadata) select 'crm-email-images', '$A/$F2.png', metadata from storage.objects where bucket_id = 'other'" storage.object.copy)" "row-level security" "copy from another bucket is refused"
like "$(as authenticated $A "$(ups $A/$F1.png "$PDF")" storage.object.copy)" "row-level security" "overwriting copy from another bucket is refused"
like "$(as authenticated $A "$(upd private/doc.pdf "bucket_id = 'crm-email-images', name = '$A/$F2.png'")" storage.object.move)" "row-level security" "move from another bucket is refused"
like "$(as authenticated $A "$(ins $A/$F2.png)" s3.object.copy)" "row-level security" "other write routes are refused"
like "$(as authenticated $A "$(ins $A/$F2.png)" '')" "row-level security" "a write with no Storage operation is refused"
ok "$(val "select count(*) from storage.objects where bucket_id = 'crm-email-images' and metadata is null")" "2" "refused copies and moves left the images untouched"
ok "$(as authenticated $A "$(ups $A/$F1.png '{}')" storage.object.upload)" "upserted" "user A can upsert their own image"
ok "$(as authenticated $A "$(upd $A/$F1.png "metadata = '{}'")" storage.object.upload_update)" "1" "user A can replace their own image"
ok "$(as authenticated $A "$(del $A/$F1.png)" storage.object.delete_many)" "1" "user A can delete their own image"

URL="https://example.supabase.co/storage/v1/object/public/crm-email-images/$A/$F1.png"
BIG="data:image/png;base64,"
ok "$(val "insert into public.crm_user_signatures (user_id, html) values ('$A', '<p>Sam</p><img src=\"$URL\" alt=\"\" style=\"max-width: 100%; height: auto\">') returning 'saved'")" "saved" "a signature with a stored image address saves"
like "$(val "update public.crm_user_signatures set html = '<img src=\"$BIG' || repeat('A', 30000) || '\">'" 2>&1)" "crm_user_signatures_html_check" "the 20,000 character signature limit still holds"
ok "$(val "insert into public.crm_email_templates (name, module, personal_owner, subject, kind, blocks) values ('T', 'lead', '$A', 'S', 'builder', '[{\"type\":\"image\",\"src\":\"$URL\"}]') returning 'saved'")" "saved" "a template with a stored image address saves"
like "$(val "update public.crm_email_templates set blocks = jsonb_build_array(jsonb_build_object('type','image','src','$BIG' || repeat('A', 700000)))" 2>&1)" "crm_email_templates_blocks_check" "the 600,000 character template limit still holds"
ok "$(val "select private.crm_html_safe('<img src=\"$URL\" onerror=\"x()\">')")" "f" "crm_html_safe still refuses event handlers"

like "$(run -f "$RB" 2>&1)" "still has images" "rollback stops while images remain"
ok "$(val "$SNAP")" "$AFTER" "a stopped rollback changes nothing"
ok "$(as authenticated $B "$(del $B/$F1.jpg)" storage.object.delete_many)" "1" "user B removes their image"
run -f "$RB" >/dev/null; ok "$?" "0" "rollback runs on an empty bucket"
ok "$(val "$SNAP")" "$BEFORE" "rollback restores the earlier buckets and policies"
run -f "$RB" >/dev/null 2>&1; ok "$?" "0" "rollback runs twice"
ok "$(val "select count(*) from public.crm_user_signatures")" "1" "rollback leaves saved signatures"
run -f "$MIG" >/dev/null 2>&1; ok "$?" "0" "migration re-applies after rollback"
ok "$(val "$SNAP")" "$AFTER" "re-apply gives the same result"
ok "$(as authenticated $A "$(ins $A/$F1.webp)")" "inserted" "uploads work after re-apply"
[ "$fail" = 0 ] && echo "all crm-email-images SQL checks passed" || { echo "some crm-email-images SQL checks failed"; exit 1; }
