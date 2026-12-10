# Who can see and change a CRM record (CRM-VIS-1)

**Requested by:** Janine Santos, the CRM user, confirmed Nov 18 2026. Designed by the portal lead.

**Tracker:** CRM-VIS-1.

**Status:** In progress. The database file from the first pull request is on TEST. Not Live until a salesperson checks Edit and Archive on someone else's lead and on their own.

## What the user sees

On a lead, client, company, pipeline opportunity, or activity (a note, task, call, or meeting):

- An Admin or a Super admin can open Edit and Archive, and can change the record.
- Anyone else can open the record and read it. Edit and Archive are greyed out unless they are the owner. The screen says "Only the owner or an admin can change this record."
- Mass update, change owner, create task, and the other bulk actions skip records that person does not own. The result says how many were skipped.

Archive is how a record leaves the working list. The database still does not erase the row.

## What is stored

The owner is the column already on the record: `owner_id` on leads, companies, pipeline opportunities, and activities, and `crm_owner_id` on clients. A new owner must still be an active person with **Can own CRM records** turned on. That check is unchanged.

Row security lets every CRM user read the CRM tables. An update is allowed only when the signed-in person is an admin, or the owner column is their login. The same check runs inside the database functions that write these records, because those functions do not use row security.

On clients, the extra policies apply only when `crm_stage` is set. That is the mark the CRM already uses: creating a client sets a stage, and the database comment says a row with a CRM stage is a CRM client. A person on a file has no stage, so these policies do not open that row. Staff logins are left out by one list of profile ids for the whole query.

Portal orders stay on `public.deals`. Those policies are not changed. The CRM Deals tab is that shared order list.

## What this does not change

Who can open the CRM. Who can be picked as an owner. Portal contact edits on a file by a processor. The Deals tab policies.

## Convert a lead you own

A Sales Person who owns a lead can open it and click Convert to client. The screen already shows that button to the owner. On TEST the database refused the new client with "Only the owner or an admin can change this record." An Admin could convert the same lead.

Convert calls `public.crm_convert_lead`, which calls `private.rpc_crm_convert_lead`. For a new client that function inserted the contact without an owner (`supabase/baseline/test_schema.sql` lines 6729-6730) and then updated the new row to copy the lead's CRM fields (lines 6731-6734). `private.contacts_crm_guard` runs before that update. The replacement in `supabase/migrations/20261125330000_crm_visibility_edit_own.sql` (the `contacts_crm_guard` entry) raises the owner message when the old owner is blank and a CRM field changes. An admin skips the check. The lead update itself is allowed when the sales person owns the lead.

The fix writes the owner and the copied fields on the insert, so the new client is not updated. `crm_need(true)` still says "The Processor has read-only access to the CRM." and is not changed. A Processor or a Preprocessor is refused, including one who owns the lead, by a check in the convert function that says "You have read-only access to the CRM." `contacts_crm_guard` and `crm_row_guard` are not changed. Pull request [607](https://github.com/Johncoester/cla-portal-demo/pull/607). Database file `supabase/migrations/20261210140000_crm_convert_lead_owner.sql`. Rollback `supabase/rollbacks/20261210140000_crm_convert_lead_owner.sql`. Not applied on TEST by the pull request.
