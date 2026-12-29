-- JN-CRM-SIGNATURE-IMG and JN-CRM-TEMPLATE-IMG (Janine Santos, Dec 22 2026; tracker rows 715 and 716).
-- Images in CRM signatures and email templates move to file storage.
--
-- Before: the editor put an uploaded image inside the HTML as a data: URL (up to 3 MB).
-- crm_user_signatures_html_check allows 20,000 characters and crm_email_templates_blocks_check
-- allows 600,000, so saving failed.
-- After: the image is a file in the crm-email-images bucket and the HTML keeps only its address.
--
--  * Public read. These images appear in emails that outside recipients open, so a private
--    bucket or an expiring signed URL would not show. Anyone who has an address can open that
--    one image. Nobody but the owner can list a folder.
--  * Path: <auth.uid()>/<random uuid>.<png|jpg|gif|webp>. The random name cannot be guessed.
--  * 2 MB (2097152 bytes) per file. PNG, JPEG, GIF and WebP only. No SVG.
--  * Only a signed-in CRM user writes, and only in their own folder. (select private.crm_user())
--    is the same check crm_user_signatures uses. It runs once per statement, not per row, and
--    keeps buyers, sellers, agents and disabled logins from hosting public files.
--  * The owner-only SELECT policy is there because Storage needs SELECT to replace or delete a
--    file. It does not let anyone list another person's files.
--  * anon gets no policy.
--  * Writes are allowed only for Storage's upload and replace operations, which enforce the size
--    and type limits. Storage copy and move skip those limits, so a file could be re-typed as SVG
--    or a private document copied in from another bucket. This is an allowlist, so copy, move and
--    any other write route are refused.
--
-- Not changed: the 20,000 and 600,000 character limits, private.crm_html_safe (it already accepts
-- an https image address), every other bucket and policy, and all saved signatures and templates.
-- Safe to run twice.
-- NOT applied by this commit. Needs a Rule 27 review. TEST only, after merge. Never production.
-- Rollback: supabase/rollbacks/20261229150000_crm_email_images.sql

begin;
set local lock_timeout = '3s';
set local statement_timeout = '60s';
set local search_path = pg_catalog, public, extensions;

do $drift$
begin
  if to_regclass('storage.buckets') is null or to_regclass('storage.objects') is null then
    raise exception 'drift: storage.buckets or storage.objects is missing';
  end if;
  if (select count(*) from information_schema.columns
      where table_schema = 'storage' and table_name = 'buckets'
        and column_name in ('public', 'file_size_limit', 'allowed_mime_types')) <> 3 then
    raise exception 'drift: storage.buckets has no size or type limit columns';
  end if;
  if to_regprocedure('storage.foldername(text)') is null then
    raise exception 'drift: storage.foldername(text) is missing';
  end if;
  if to_regprocedure('storage.allow_any_operation(text[])') is null then
    raise exception 'drift: storage.allow_any_operation(text[]) is missing; it is needed to block copy and move into crm-email-images';
  end if;
  if to_regprocedure('private.crm_user()') is null or to_regprocedure('private.crm_html_safe(text)') is null then
    raise exception 'drift: private.crm_user() or private.crm_html_safe(text) is missing';
  end if;
  if not has_function_privilege('authenticated', 'private.crm_user()', 'EXECUTE') then
    raise exception 'drift: authenticated cannot run private.crm_user()';
  end if;
  if not private.crm_html_safe('<img src="https://example.supabase.co/storage/v1/object/public/crm-email-images/00000000-0000-4000-8000-000000000001/00000000-0000-4000-8000-000000000002.png" alt="">') then
    raise exception 'drift: private.crm_html_safe refuses a stored image address';
  end if;
end
$drift$;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('crm-email-images', 'crm-email-images', true, 2097152,
        array['image/png', 'image/jpeg', 'image/gif', 'image/webp']::text[])
on conflict (id) do update
  set public = excluded.public,
      file_size_limit = excluded.file_size_limit,
      allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists crm_email_images_select on storage.objects;
create policy crm_email_images_select on storage.objects for select to authenticated
using (bucket_id = 'crm-email-images'
  and (storage.foldername(name))[1] = (select auth.uid())::text
  and (select private.crm_user()));

drop policy if exists crm_email_images_insert on storage.objects;
create policy crm_email_images_insert on storage.objects for insert to authenticated
with check (bucket_id = 'crm-email-images'
  and (storage.foldername(name))[1] = (select auth.uid())::text
  and (select private.crm_user())
  and name ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.(png|jpg|gif|webp)$'
  and storage.allow_any_operation(array['object.upload', 'object.upload_update']));

drop policy if exists crm_email_images_update on storage.objects;
create policy crm_email_images_update on storage.objects for update to authenticated
using (bucket_id = 'crm-email-images'
  and (storage.foldername(name))[1] = (select auth.uid())::text
  and (select private.crm_user()))
with check (bucket_id = 'crm-email-images'
  and (storage.foldername(name))[1] = (select auth.uid())::text
  and (select private.crm_user())
  and name ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.(png|jpg|gif|webp)$'
  and storage.allow_any_operation(array['object.upload', 'object.upload_update']));

drop policy if exists crm_email_images_delete on storage.objects;
create policy crm_email_images_delete on storage.objects for delete to authenticated
using (bucket_id = 'crm-email-images'
  and (storage.foldername(name))[1] = (select auth.uid())::text
  and (select private.crm_user()));

do $check$
begin
  if not exists (select 1 from storage.buckets
                 where id = 'crm-email-images' and public and file_size_limit = 2097152
                   and allowed_mime_types = array['image/png', 'image/jpeg', 'image/gif', 'image/webp']::text[]) then
    raise exception 'readback: the crm-email-images bucket is not set up as expected';
  end if;
  if (select count(*) from pg_policies
      where schemaname = 'storage' and tablename = 'objects' and roles = array['authenticated']::name[]
        and policyname in ('crm_email_images_select', 'crm_email_images_insert', 'crm_email_images_update', 'crm_email_images_delete')) <> 4 then
    raise exception 'readback: the four crm-email-images policies are not installed';
  end if;
  if (select count(*) from pg_policies
      where schemaname = 'storage' and tablename = 'objects'
        and policyname in ('crm_email_images_insert', 'crm_email_images_update')
        and with_check like '%allow_any_operation%') <> 2 then
    raise exception 'readback: the crm-email-images write policies are not limited to uploads';
  end if;
end
$check$;

commit;
