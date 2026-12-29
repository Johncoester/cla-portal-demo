# Images in CRM email signatures and templates

**Requested by:** Janine Santos, Dec 22 2026, 3:28 PM ET (JN-CRM-SIGNATURE-IMG, row 715) and 4:02 PM ET (JN-CRM-TEMPLATE-IMG, row 716).

**Status:** In progress. Not Live. See [ROADMAP.md](../../ROADMAP.md).

## Problem

The editor put an uploaded image inside the email text itself. The database allows 20,000 characters for a signature and 600,000 for a template, so saving failed.

## What the user sees

- My email signature, written templates, the graphic builder and Send Email accept PNG, JPG, GIF and WEBP images up to 2 MB.
- A file that is too large or the wrong type gets a message that says what to choose instead.
- While an image uploads, the screen says "Uploading...". The builder will not save until it finishes.
- Images saved before this change still show and are left as they are.
- If an image pasted or dropped in another way makes the content too long to save, that image is moved to storage when the person saves.

## Who can do it

- Anyone with CRM access (Admins, Sales Person, Sales Team, Processor, Preprocessor) can upload into their own folder only.
- Buyers, sellers, agents and signed-out visitors cannot upload.
- Anyone who has an image's address can open that image. This is needed for recipients to see it. Addresses are random and cannot be listed by others. Do not use this for private documents.

## Technical

- Bucket `crm-email-images`, public read, 2097152 bytes, paths `<user id>/<uuid>.<ext>`.
- Migration and rollback: `20261229150000_crm_email_images.sql`. The rollback refuses while the bucket holds images.
- Only direct uploads and replacements may write to the bucket. Copying or moving files in is refused, because those skip the size and type limits.
- The database size limits and `private.crm_html_safe` are unchanged.
- The screens never replace or delete a stored image, because clones and saved emails may share it.
- The offline demo has no storage and still keeps images inline.

## Not included

Sending CRM email. Moving older images to storage. Cleaning up unused images.
