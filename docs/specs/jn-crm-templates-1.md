# Clone a CRM email template onto any module

**Requested by:** Janine Santos. Tracker JN-CRM-TEMPLATES-1.

**Status:** In progress. Pull request: [PR 601](https://github.com/Johncoester/cla-portal-demo/pull/601). Not Live until this is merged and someone checks it on TEST. No database file. See [ROADMAP.md](../../ROADMAP.md).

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

## What this does not change

Nothing is emailed. Who can see a template is unchanged. A Processor still cannot create or change a template. The module on an existing template still cannot be edited in place.
