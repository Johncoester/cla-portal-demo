-- Rolls back 20261229150000_crm_email_images.sql.
-- Drops the four crm-email-images policies, so nobody can upload, replace or delete there.
-- If the bucket is empty, the bucket row is removed too.
-- If the bucket still holds images, this file stops and changes nothing. Those images may be in
-- saved signatures, templates and emails. Removing them is a separate Storage API step that needs
-- its own approval. This file never deletes storage.objects rows.
-- Signatures, templates and their limits are not touched.
-- Safe to run twice. NOT applied by this commit. Never production.

begin;
set local lock_timeout = '3s';
set local statement_timeout = '60s';
set local search_path = pg_catalog, public, extensions;

do $undo$
begin
  if exists (select 1 from storage.objects where bucket_id = 'crm-email-images') then
    raise exception 'The crm-email-images bucket still has images. Nothing was changed. Remove them through the Storage API first (that breaks any signature, template or email that uses them), then run this again.';
  end if;

  drop policy if exists crm_email_images_select on storage.objects;
  drop policy if exists crm_email_images_insert on storage.objects;
  drop policy if exists crm_email_images_update on storage.objects;
  drop policy if exists crm_email_images_delete on storage.objects;

  if exists (select 1 from storage.buckets where id = 'crm-email-images') then
    -- Storage refuses direct deletes unless this is on for the transaction. Only the empty bucket row goes.
    perform set_config('storage.allow_delete_query', 'true', true);
    delete from storage.buckets where id = 'crm-email-images';
    perform set_config('storage.allow_delete_query', 'false', true);
  end if;

  if exists (select 1 from storage.buckets where id = 'crm-email-images')
     or exists (select 1 from pg_policies where schemaname = 'storage' and tablename = 'objects'
                and policyname like 'crm\_email\_images\_%') then
    raise exception 'readback: crm-email-images is still installed';
  end if;
end
$undo$;

commit;
