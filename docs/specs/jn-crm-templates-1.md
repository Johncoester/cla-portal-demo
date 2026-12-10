# Clone a CRM email template onto any module

**Requested by:** Janine Santos. Tracker JN-CRM-TEMPLATES-1.

**Status:** Clone is on main ([PR 601](https://github.com/Johncoester/cla-portal-demo/pull/601)). The follow-up fixes below are in [PR 602](https://github.com/Johncoester/cla-portal-demo/pull/602). Not Live until someone checks them on TEST. No database file. See [ROADMAP.md](../../ROADMAP.md).

## What the user sees

On an email template (CRM, Templates, open a template), a person who can change the CRM sees Clone. A Processor does not.

Clone asks for a new name and a module: Leads, Clients, Companies, or Opportunities. Saving makes a new template and opens it. The new template has that name and that module. The subject and the email are copied as written, including merge fields. The folder stays when it is a shared folder or the person's own folder. The copy belongs to the person who cloned it.

The template they started from is unchanged. A blank name is not saved. The message says "Template Name is required."

Save As is still there. Save As stays on the same module and still asks for a folder. Clone is the way to put a copy on a different module.

Deals, the portal's orders, is its own template module. See Deals below. An Opportunities template can still be cloned onto Leads.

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

## Deals

Deals is its own template module, the same Deals list as the portal's orders. It is not Opportunities.

The new-template form, the template list filter, and Clone offer Deals. A Leads template can be cloned onto Deals. The original stays a Leads template. Merge fields in the copy stay written as they were.

On a Deal, Insert Template offers Deals templates. The fields are the ones the Deal page already shows: Deal Name (the property address), File Number, Property Address, State, Amount, Loan Amount, Stage, Closing Date, Open Date, Deal Owner, Sales Reps, Transaction Type, Lender, Loan Officer, Buyer Agent TC, Listing Agent TC, and Processor.

A Processor still cannot create or change a template.

The database check on `crm_email_templates.module` adds `deal`. The read, insert, and update policies do not look at the module, so they are unchanged. Migration `supabase/migrations/20261210130000_crm_email_template_deal.sql`. Rollback `supabase/rollbacks/20261210130000_crm_email_template_deal.sql` refuses while a Deals template exists. Pull request: [PR 605](https://github.com/Johncoester/cla-portal-demo/pull/605).

## Deal contacts and leaving the editor (Janine, Dec 10 2026)

On a Deal, Insert Template also fills the people on the order. Buyer 1 through Buyer 4, Seller (then Seller 2 through Seller 4), Buyer Agent (and Buyer Agent 2), Listing Agent (and Listing Agent 2), Lender (and Lender 2), and Transaction Coordinator (and a second one) each have a name, an email, and a phone when that person is on the order. Loan Officer, Buyer Agent TC, Listing Agent TC, and Processor keep the name the Deal page already shows, and also offer email and phone. Lender Name is the lender person, or the lender company when there is no lender person.

Those values come from the deal's party list, the same list the deal already loads. There is no extra read for each field, and no database change. Pull request: [PR 613](https://github.com/Johncoester/cla-portal-demo/pull/613).

Save, Save as Draft, Save As, and Clone keep their messages, then leave the editor and open the template list with that template marked. After a clone, the browser tab is titled CRM Templates, not the original template's name. Opening the copy later titles the tab with the copy's name.

## What this does not change

Nothing is emailed. Who can see a template is unchanged. A Processor still cannot create or change a template. The module on an existing template still cannot be edited in place.
