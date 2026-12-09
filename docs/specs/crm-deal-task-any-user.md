# Deal tasks can be assigned to any CRM user

Janine Santos, Dec 4 2026: "Deal tasks should be assignable to any CRM user, if possible."

On a deal in the CRM, the task form's Assigned to list and mass update's Assign to list are the CRM users already loaded for the page. That list is the same one as Change owner on a lead, client, or company: an active sales rep, processor, preprocessor, sales team member, or admin, plus anyone who already has Can own CRM records turned on. A disabled or removed person is not listed. A transaction coordinator and an outside user are not listed.

Saving a deal task stores that person as the task owner. A sales person can assign a deal task to someone else. A lead, client, company, or meeting still follows the old rule: a sales person assigns those only to themselves, and the owner is still a sales person, sales team member, or admin.

Who may edit is unchanged. A processor or preprocessor still has read-only access to the CRM, so they still cannot create or change a deal task here. A super admin and a sales person who can already edit can save.

Mass update of deal tasks uses that same list. It no longer says the task goes to the file's processor, and it no longer creates a portal task stuck on the Processor role. The task is the deal's CRM task, assigned to the person you pick.

The Deals list does not make an extra request for this. The CRM user list is the one already read when the CRM opens.

## Database file

`supabase/migrations/20261209120000_crm_deal_task_any_user.sql`

Rollback: `supabase/rollbacks/20261209120000_crm_deal_task_any_user.sql`

The file replaces the task-owner line inside `private.crm_row_guard()` only when the activity is on a deal. It checks that function's current definition first (`md5` `bf376cb3c0c3a7dba142aa9539ad774b`, the body from `20261204100000`). A deal task then uses `private.crm_deal_task_owner`, which allows the same people as the owner list and still refuses a processor who tries to save. Other tasks keep `private.crm_assignee_check`. No new row-security policy. No per-row helper on the Deals list.

Not applied on TEST. The lead applies it. Never production.

## Cache stamp

202612080840, above main's 202612080820 and above open pull request 598 (202612080830), so a saved copy of the shell is not reused.
