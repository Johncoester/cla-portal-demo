# Clone a CRM email template onto any module

**Requested by:** Janine Santos. Tracker JN-CRM-TEMPLATES-1.

**Status:** Clone is on main ([PR 601](https://github.com/Johncoester/cla-portal-demo/pull/601)). The follow-up fixes below are in [PR 602](https://github.com/Johncoester/cla-portal-demo/pull/602). Not Live until someone checks them on TEST. No database file. See [ROADMAP.md](../../ROADMAP.md).

## What the user sees

On an email template (CRM, Templates, open a template), a person who can change the CRM sees Clone. A Processor does not.

Clone asks for a new name and a module: Leads, Clients, Companies, or Opportunities. Saving makes a new template and opens it. The new template has that name and that module. The subject and the email are copied as written, including merge fields. The folder stays when it is a shared folder or the person's own folder. The copy belongs to the person who cloned it.

The template they started from is unchanged. A blank name is not saved. The message says "Template Name is required."

Save As is still there. Save As stays on the same module and still asks for a folder. Clone is the way to put a copy on a different module.

An order Deal is not one of the email-template modules, so it is not in the list. An Opportunities template (the pipeline people sometimes call deals) can be cloned onto Leads.

## Attachments

On the demo data, the copy lists the same attached files. A file that was detached is not on the copy.

On the hosted portal, Clone also copies the file list. Each file is a new row that points at the same stored file. Nothing is uploaded again, and no storage rule is added. The database already allows the person who just created the template to attach a file to it, and it only accepts a file row that belongs to that template. A detached file is not copied.

Nothing in the portal deletes a template, a template file row, or the stored file. Detach only marks the file off that one template. Retire only hides the template. The stored file stays, which matters because a clone can point at the same stored file as the original. Any future cleanup of stored files must look first for another attachment row with that same storage path. If one still points at it, the stored file stays.

If copying the file list stops partway, the new template stays. The database refuses to delete a template or a file row, so the copy cannot be rolled back. The person sees which files did not copy, and the new template opens so they can attach those files again. A file that did copy stays on the new template.

## Saving a new template

Save and Save as Draft ignore a second click while the first save is still running, including while the folder window is open. The buttons are disabled until that save finishes. One click, and a second click during that save, each create one template.

The first create on TEST saved two identical rows. Save had no guard. A second click while the first insert was still running started another insert. There is no retry, and the button is not inside a form, so this was a second click (or a second listener from the page being drawn twice), not a second submit of one form. The guard is shared by every drawing of the editor, so a second listener cannot insert again either. If the folder window is closed without saving, Save is ready again and nothing is created.

A blank Template Name is not saved. The message says "Template Name is required."

## Attachments on Save

"CRM attachments are not set up on this portal yet." shows only when the person adds a file, or when Save is storing a file they picked before the first save. A save with no file does not show it.

Detach on a file that has not been uploaded yet removes it from the list. Save then does not try to store that file. Detach on a file that is already on a saved template still only marks it off that template.

## Clone and unsaved edits

If the template has unsaved edits, Clone asks "Close without saving? Your changes will be lost." That is the same question Close already asks. No leaves the editor as it is. Yes opens Clone, and the edits that were not saved are not written to the original.

## What this does not change

Nothing is emailed. Who can see a template is unchanged. A Processor still cannot create or change a template. The module on an existing template still cannot be edited in place.
