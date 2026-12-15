# Move or delete several CRM email templates

**Requested by:** Janine Santos. Tracker JN-CRM-TEMPLATES-2.

**Status:** In progress. Not Live. Nothing has been applied on TEST. See [ROADMAP.md](../../ROADMAP.md).

## What the user sees

On CRM, Templates, a person who can change the CRM sees a checkbox on each template and a select-all checkbox in the header. A Processor does not.

When one or more templates are ticked, a bar shows how many are selected, plus Move to Folder, Delete, and Clear.

Move to Folder asks for a folder that is already in the list. It does not create a folder. The selected templates that this person may edit move into that folder. The others stay, and the page names them.

Delete asks "Delete N templates permanently? This can't be undone." Cancel leaves everything as it is. Confirm removes the templates that this person may edit. The others stay, and the page names them. The ticks clear and the list refreshes.

Retire is unchanged. It still only hides one template.

## Who can do it

The same people who can already edit a template: the person who made it, or an Admin or Super admin. A Processor cannot. A Sales person cannot change someone else's template. The page says which ones were not moved or deleted, and why.

## What a delete removes

The template itself is deleted. A favorite of it is removed. The link from the template to a file is removed. The stored file stays, so another template that shares that file is not broken. A drafted email stays. It no longer points at the deleted template. Folders, signatures, and a file on its own are not deleted.

## Database

`crm_email_templates` already has an update policy, `crm_email_templates_update`. It does not have a delete policy, a delete grant, or a guard that allows delete. File links, favorites, and a drafted email's template link would also block a delete.

Migration `supabase/migrations/20261215233000_crm_email_template_bulk_delete.sql`. Rollback `supabase/rollbacks/20261215233000_crm_email_template_bulk_delete.sql`. Not applied anywhere by this change.

The new delete policy copies the update policy's check. It uses `private.crm_editor()`, `private.is_admin()`, and the template's `created_by` and `personal_owner`. It does not add a helper, and it does not call `private.crm_template_editable`.

## What this does not change

Nothing is emailed. Who can see a template is unchanged. Clone still does not delete a half-copied template. Other CRM lists are unchanged.
