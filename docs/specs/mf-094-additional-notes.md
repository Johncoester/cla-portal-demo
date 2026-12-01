# Additional instructions or notes (MF-094)

Asked by Matt Landsberg, Portal Feedback, Dec 1 2026, 11:26 AM ET (Gmail 1a2326dd12b46efb). Seller User item 3. Confirmed Dec 1 2026, 3:16 PM ET (Gmail 1a23340d083262bb). His answer was C, verbatim: "everywhere else also". Tracker row MF-094 (Requests row 527). Pull request: [PR 493](https://github.com/Johncoester/cla-portal-demo/pull/493).

## What it does

Wherever the portal showed the exact question "Anything else we should know?", it now shows "Additional instructions or notes".

That question is the optional notes box on:

- Personal information, for a buyer and for a seller (including a copy that was already saved)
- How you want your proceeds, for a seller

The same words appear on the Task Templates page for an Admin or Super admin, because that page lists the questions on the current template.

The box is still optional. A note already saved stays on the same answer. No new notes box is added (those are MF-096 and MF-097).

## Who sees it

- Client-Buyer: the question on their own Personal information. They do not see the seller's form or How you want your proceeds.
- Client-Seller: the question on their own Personal information and on How you want your proceeds.
- Processor, Preprocessor, Admin, and Super admin: the same questions when they open those tasks. Admin and Super admin also see the wording on Task Templates.
- Transaction Coordinator: the question on Personal information. On How you want your proceeds they see a saved note under the new wording; bank numbers stay masked and they cannot edit that form.
- Buyer Agent, Listing Agent, Sales Person, and Sales Team do not see this question. Those tasks are personal to the client. Sales can open the file but not the answers.

## Database

The wording is stored on the task template, so the hosted portal keeps the old question until this file is applied on TEST:

`supabase/migrations/20261201210000_mf094_notes_label.sql`

Rollback: `supabase/rollbacks/20261201210000_mf094_notes_label.sql`

The undo only restores the notes question on Personal information and How you want your proceeds. It does not change a later notes box that uses the same words on another task.

The file updates the stored label only. It does not move copies, change the answer key, or change who can see a task. It is not applied by the pull request. It does not touch production.

`20261131460000_mf094_added_to_order_email.sql` is a different change that is already on main. This item does not edit that file.

## What is not done

- The database file is not applied on TEST. Until it is, testportal.clatitle.com still shows the old question.
- Not Live. Matt is not asked to test until it is live on TEST.
- MF-096 and MF-097 (new notes fields) are not part of this change.
