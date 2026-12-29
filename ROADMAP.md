# CLA Title Portal roadmap

This file lists the portal's major features: how each one should work, how far along it is, and what is left to do. It is written for the whole team, not only developers.

**What the statuses mean**

- **Planned**: agreed or requested, but nothing has been built yet.
- **In progress**: someone is building it now, with an open pull request.
- **Partial**: some of it works on TEST, and some of it is still missing.
- **Done**: everything described works on TEST and has been checked there.

**The rule:** every pull request that touches a feature updates this file in the same pull request: its status, what's built, what's missing, the pull request link and any new decisions (AGENTS.md rule 22). The full write-up for each feature lives in [docs/specs/](docs/specs/), one file per feature.

---

## My Orders: Mail Boss filters, sorting, search and email age (MF-189)
- **Status:** In review (pull request open, database change, needs Rule 27 review). Matt Landsberg, reply on the MF-176 Mail Boss test email (Dec 27 2026 3:27 PM ET, Gmail 1a2b92feffe1acbc), confirmed Dec 28 2026 11:19 AM ET (Gmail 1a2bd7392f282a76). Tracker row 734.
- **How it should work:** Mail Boss can be filtered by Unread, File status and Assigned processor, sorted by Newest, Oldest or File number, and searched by file number, address, sender or subject. Each email shows its age ("3h", "2d 4h").
- **What's built:** a filter bar on the Mail Boss tab and the age on each row, served by a new read-only function public.mail_boss_search (20261229160000_mf189_mail_boss_search.sql) that reuses the MF-176 access rules.
- **Missing:** Rule 27 review, then the database file on TEST.
- **Speed:** still one call to open Mail Boss; one call per filter change.
- Tests: test/test-mf-189-mail-boss-filters.js, test/test-mf-189-mail-boss-search-sql.sh.

## CRM: images in email signatures and templates save (JN-CRM-SIGNATURE-IMG, JN-CRM-TEMPLATE-IMG)
- **Status:** In progress (pull request open, needs a Rule 27 review, database file not applied). Janine Santos, Dec 22 2026, 3:28 PM and 4:02 PM ET. Tracker rows 715 and 716.
- **How it should work:** a person adds an image to their signature or an email template and it saves.
- **What's built:** uploaded images are kept in file storage and the email holds only the image's address. PNG, JPG, GIF and WEBP up to 2 MB. A file that is too large or the wrong type gets a plain message. Images saved the old way still show.
- **Missing:** the database file applied on TEST and a check there. CRM emails still save as "Drafted (not sent)".
- **Decisions:** file storage instead of a larger database limit. Images can be opened by anyone who has the address, so recipients see them. Only CRM users can upload, each into their own folder.
- **Speed:** nothing extra on page load. Saved signatures and templates stay small.
- Spec: [docs/specs/jn-crm-email-images.md](docs/specs/jn-crm-email-images.md). Pull request: [PR 723](https://github.com/Johncoester/cla-portal-demo/pull/723). Tests: test/test-crm-email-images.js, test/test-crm-email-images-sql.sh.

## File pages: Disbursement date hidden from clients and agents (MF-187)
- **Status:** In review (pull request open, no database change). Matt Landsberg, email "Portal Feedback Dec 27" (Dec 27 2026 3:13 PM ET, Gmail 1a2b92392548a74c), confirmed Dec 28 2026 11:19 AM ET (Gmail 1a2bd7392f282a76). Tracker row 732.
- **How it should work:** agents, buyers, sellers and agents' TCs don't see the Disbursement date. CLA staff keep it.
- **What's built:** the Disbursement date is removed for those users from the file header and from "At a glance" on File Overview. The other places that show it (Place Order, Edit order, Accounting, Post-closing, CRM) are staff-only already.
- **Missing:** nothing known. The "Disbursed Funds" milestone is a progress step, not the date, and stays.
- **Speed:** no extra calls.
- Test: test/test-mf-187-hide-disbursement-date.js.

## Propose a closing time: proposals as cards on a phone (MF-186)
- **Status:** In review (pull request open, no database change). Matt Landsberg, email "Portal Feedback Dec 27" (Dec 27 2026 3:13 PM ET, Gmail 1a2b92392548a74c), confirmed Dec 28 2026 11:19 AM ET (Gmail 1a2bd7392f282a76). Tracker row 731.
- **How it should work:** on a phone, buyers and sellers can read their proposed closing times easily, one card per proposal.
- **What's built:** look only (CSS). On screens 640px and narrower each proposal is a card: date and time on top, the status under it, then Where, Proposed by and Note. Wider screens are unchanged.
- **Missing:** agents and staff still see the table; the request covered buyers and sellers.
- **Speed:** CSS only.
- Test: test/test-mf-186-mobile-proposal-cards.js.

## Propose a closing time: remote online notarization for buyers on cash deals only (MF-185)
- **Status:** In review (pull request open, no database change). Matt Landsberg, email "Portal Feedback Dec 27" (Dec 27 2026 3:13 PM ET, Gmail 1a2b92392548a74c), confirmed Dec 28 2026 11:19 AM ET (Gmail 1a2bd7392f282a76). Tracker row 730.
- **How it should work:** a buyer can propose remote online notarization only on a cash deal. On a financed deal the choice is hidden completely. Sellers can still pick it on financed deals.
- **What's built:** in Propose a closing time, "Remote (online)" is left out for a buyer when the file has a loan amount above 0 or is a refinance. This includes a buyer who is also their own agent.
- **Decisions:** a file with no loan amount counts as cash, the same test the rest of the portal uses. Agents proposing for a buyer were not part of the request and are unchanged.
- **Missing:** the limit is on the screen only; the database does not enforce it. Earlier proposals are left as they are.
- **Speed:** no extra calls.
- Test: test/test-mf-185-buyer-ron-cash-only.js.

## Messages: Start a conversation shows the Processor's name (MF-184)
- **Status:** In review (pull request open, no database change). Matt Landsberg, email "Portal Feedback Dec 27" (Dec 27 2026 3:13 PM ET, Gmail 1a2b92392548a74c), confirmed Dec 28 2026 11:19 AM ET (Gmail 1a2bd7392f282a76). Tracker row 729.
- **How it should work:** when a buyer or seller starts a conversation, To shows the assigned Processor by name, for example "Caroline Kim (Processor)".
- **What's built:** the name is taken from the file's CLA team, the same list the Overview uses. The Preprocessor line reuses that one read. The Reply window for a file email names the Processor too. Agents and staff keep their recipient list.
- **Missing:** nothing known.
- **Speed:** nothing on page load. At most one read when the window opens, shared with the Preprocessor line.
- Test: test/test-mf-184-processor-name.js.

## Tasks: status visible on a phone without scrolling sideways (MF-183)
- **Status:** In review (pull request open, no database change). Matt Landsberg, email "Portal Feedback Dec 27" (Dec 27 2026 3:13 PM ET, Gmail 1a2b92392548a74c), confirmed Dec 28 2026 11:19 AM ET (Gmail 1a2bd7392f282a76). Tracker row 728.
- **How it should work:** on a phone, every role sees each task's status (such as "Done") without scrolling sideways.
- **What's built:** look only (CSS). On screens 640px and narrower each task is a stacked block: the task name and its status on the first line, then who it's for, the due date and the buttons. Covers the file Tasks list for all roles, the staff Tasks page and the coordinator dashboard task list. The green, navy, orange and red row colors stay. Wider screens are unchanged.
- **Missing:** nothing known. The Task Grid (one column per task) is a different layout and is unchanged.
- **Speed:** CSS only.
- Test: test/test-mf-183-mobile-task-status.js.

## File Overview: "Ask for an update" switched off for now (MF-182)
- **Status:** In review (pull request open, no database change). Matt Landsberg, email "Portal Feedback Dec 27" (Dec 27 2026 3:13 PM ET, Gmail 1a2b92392548a74c), confirmed Dec 28 2026 11:19 AM ET (Gmail 1a2bd7392f282a76). Tracker row 727.
- **How it should work:** buyers, sellers, agents and agents' TCs don't see "Ask for an update" / "Request Update" for now. Questions go through Messages. Matt plans to bring the feature back in a new form.
- **What's built:** one switch (ASK_FOR_UPDATE_ON in js/pages/client-overview.js) hides the button, the form and the person's own list of update requests. The forms and saved requests are kept. CLA staff still see and can answer update requests.
- **Missing:** the replacement Matt mentioned.
- **Speed:** one fewer read on the buyer and seller overview.
- Test: test/test-mf-182-hide-ask-update.js.

## File links: a clear message when the signed-in account can't open the file (MF-188)
- **Status:** In review (pull request open, no database change). Matt Landsberg, email "Portal Feedback Dec 27" (Dec 27 2026 3:13 PM ET, Gmail 1a2b92392548a74c), confirmed Dec 28 2026 11:19 AM ET (Gmail 1a2bd7392f282a76). Tracker row 733. The new-file link for MD-26-98006 showed "cannot coerce the result to a single JSON object".
- **What was wrong:** the browser that opened both links was still signed in to a different test account (the seller on MD-26-97814), which is not on MD-26-98006. The database rightly hid the file and the portal showed its raw error. The agent and the agent's TC on that file are two different logins, and both have access.
- **How it should work:** someone who opens a file link under the wrong account is told which account they are signed in with and can switch to the right one.
- **What's built:** a plain "This file isn't available" screen with the signed-in account and a "Switch account" button. It logs out and, after the next sign-in, returns to the same file. Who can open a file is unchanged.
- **Missing:** nothing known. Matt to retest.
- **Speed:** no extra page calls or queries.
- Test: test/test-mf-188-file-link-wrong-account.js.

## My Orders: Mail Boss tab for incoming file emails (MF-176)
- **Status:** In review (pull request open, database change, needs Rule 27 review). Matt Landsberg, email "Portal Test Feedback Dec 22" (Gmail 1a29eaf7466c95e0, Dec 22 2026 11:56 AM ET): "create a "Mail Boss" tab so a processor can see all file-specific emails that have come in for a file (and others can also see and assist in responding). This will be a tab/button at the My Orders Screen." Answers: Gmail 1a29f1ce7245feea and Gmail 1a29f389a8159007 (Dec 22 2026 2:26 PM ET).
- **How it should work:** a Mail Boss tab on My Orders lists the emails that came in on CLA files, across files, newest first, not grouped by file. CLA operations can see them and open one to read and reply from the file's Email tab. Only emails tied to a file. Sales people are left out for now. CLA transaction coordinators yes; transaction coordinators working with an agent no.
- **What's built:** the Mail Boss tab on My Orders for Processor, Preprocessor, Transaction Coordinator (CLA staff login), Admin and Super admin. One list, 50 at a time with "Show older emails". Each row shows date/time, sender, subject, preview, file number, address and file status, and opens that email on the file's Email tab, where the existing Reply button is. Unread rows are marked from the same per-person read data as the Email tab. The database function `public.mail_boss_list` checks the role itself and returns only incoming emails on files the person can open, in their demo or real scope. New partial index on incoming emails. The existing deal_emails policy and the file Email tab are unchanged.
- **Decisions (defaults):** incoming only; emails on closed, on-hold and cancelled files are included; a sales person or sales team with Admin access is still left out; the same email received in two CLA mailboxes can show twice; demo mode shows an empty list with a note (file emails exist only on hosted data).
- **Missing:** not merged, database file not applied, not checked on TEST. Replying needs the person's own Gmail connected. Matt to confirm the defaults and test.
- Test: `test/test-mf-176-mail-boss.js`, `test/test-mf-176-mail-boss-sql.sh`.
## File Overview: Order Status milestones fit on a phone (MF-180)
- **Status:** In review (pull request open, no database change). Matt Landsberg, email "Portal Test Feedback Dec 22" (Gmail 1a29eaf7466c95e0, Dec 22 2026 11:56 AM ET): "correct the milestones so they fit on the screen per the picture... This should apply to all users." Answered Dec 22 1:56 PM ET (Gmail 1a29f1ce7245feea): "I think shrink a little and wrap". Tracker row 710.
- **How it should work:** on a phone, every Order Status milestone is on the screen with no sideways scrolling, a little smaller and wrapped onto more lines, for all users. Desktop stays as it is.
- **What's built:** look only (CSS). On screens 560px wide and narrower, the 10 Order Status milestones on File Overview wrap onto two rows of 5 (first row Opened to Schedule Closing, second row Processing to Disbursed Funds). Labels go from 11px to 10px and circles from 17px to 15px; the circles get an invisible larger tap area (about 31px) so staff can still tap them to check or uncheck. Applies to every role that sees this bar: Buyer Agent, Listing Agent, Processor, Preprocessor, Admin, Super admin, Sales Person, Sales Team. Client-Buyer, Client-Seller and Transaction Coordinator see the closing-progress pills instead, which already wrap and fit. Wider screens (561px and up) are unchanged.
- **Missing:** nothing known. Not merged or checked on TEST. Matt to check the look on a phone on TEST.
- **Not in this change:** FF-134 (Francis's seller dashboard redesign, including the duplicate "Buyer info received" steps) and MF-179 (top tabs).
- **Speed:** CSS only; no extra page calls or queries.
- Test: test/test-mf-180-mobile-milestones-fit.js (source checks).

## Portal startup: recover from a temporary server error (BOOT-RETRY-1)
- **Status:** In review (pull request open, no database change). Source: the TEST walkthrough on main (e2e-roles-test.yml run 51270856974, Dec 23 2026) failed on all three attempts because GitHub Pages answered one startup script file with HTTP 503 and the page stayed blank.
- **How it should work:** if a startup script file fails to load, the portal reloads itself (at most twice) instead of showing a blank page. If it still cannot load, it shows "The portal didn't load. Check your connection and try again." with a Reload button.
- **What's built:** a small inline script in index.html that notices a failed local script file (or a finished page where the portal never started) and reloads after a short wait; app.js marks the portal started and clears the retry count. A normal load makes no extra requests.
- **Missing:** nothing known. A file that hangs without failing or finishing is not covered by the backstop, which waits for the page to finish loading.
- Test: test/test-boot-retry.js.

## Mobile file pages: buyers and sellers get the latest top row on a phone (MF-179)
- **Status:** In review (PR open, no database change). Matt Landsberg, email "Portal Test Feedback Dec 22" (Gmail 1a29eaf7466c95e0, Dec 22 2026 11:56 AM ET); answered Dec 22 2026 1:56 PM ET (Gmail 1a29f1ce7245feea): "they were correct based on the latest design. I'm not sure what was clicked on to revert back to the original design." Tracker row 709.
- **How it should work:** on a phone, every screen in a file shows the latest top-tab design for buyers and sellers too, the same row other roles got in MF-170 (This File, then the tasks, messages and documents buttons).
- **What was wrong:** nothing switched back inside a file. Matt's test login (ABC Entity) is the Listing Agent on MD-26-97677 and the seller on MD-26-97814. On the agent file it saw the MF-170 row (IMG_3026); on the seller file it saw the older pill tabs (IMG_3027), because MF-170 (PR 693) left the light buyer / seller layout unchanged. Both screenshots were taken Dec 21 2026, 11:51 AM and 11:54 AM, after PR 693 went live.
- **What's built:** look only (JS shell + CSS). On a phone (860px and narrower), a Client-Buyer or Client-Seller file page shows This File, To-do list, Messages (with the unread count) and Documents at the top, on every page in the file. This File opens the buyer's or seller's own pages (Overview, To-do list, My Tasks, Messages, Documents, Closing appointment, Activity) in the same drawer other roles use. The old pill tabs are hidden on a phone. On a computer the pill tabs stay as they are. Transaction Coordinators, an agent who is also a buyer or seller on the same file, agents and staff are unchanged.
- **Missing:** Matt to check the look on TEST. The milestone bar on a phone is MF-180 (separate PR).

## Uploads: drag and drop a file (MF-173)
- **Status:** In review, review fix pushed (no database change). Source: Matt Landsberg, email "Portal Test Feedback Dec 22" (Gmail 1a29eaf7466c95e0, Dec 22 2026 11:56 AM ET): "applied to all users, allow a user to drag and drop a file"; answered Dec 22 2026 1:56 PM ET (Gmail 1a29f1ce7245feea): "also task uploads, emails, messasge attachments". Tracker row 703.
- **How it should work:** every place where a user can choose a file in Documents, task uploads, email attachments and message attachments also accepts a file dragged and dropped onto it, for every role that can already upload there. Dropped files go through the same checks as chosen files.
- **What's built:** one shared helper (js/pages/file-drop.js). Each upload box gets a dashed outline, a short "or drag and drop here" note (hidden on phones and touch screens) and a highlight while a file is dragged over it. A dropped file is put into the same file box the chooser uses and the box's own change runs, so type, size, count, naming and permission checks are unchanged. A box that takes one file keeps only the first dropped file. A file dropped anywhere else on the page no longer makes the browser open it and leave the page. Review fix (Dec 22 2026): that page-wide guard leaves alone a file dragged straight onto any enabled file box, so Library, profile picture, feedback, HR and CRM file boxes still take a dropped file as they did before, and it leaves alone any drop area whose own handler already accepted the drag. The highlight also clears when the drag leaves the box or the file is dropped elsewhere. Message attachments already had a drop area; it now uses the same helper. Covered: Documents > Upload here; task upload boxes (ID and entity documents); Email > New email / Reply > Attach from your computer; message attachments in Share Files / New Conversation and thread replies; coordinator overview Documents / Upload and Quick upload signed ALTA; Place Order document boxes. Sales Person and Sales Team have no Documents upload, so they get no drop area there.
- **Missing:** Library, profile pictures, feedback screenshots, HR documents, the e-sign site and CRM uploads are outside the four areas Matt named and are unchanged. Choosing a file while a task "Save progress" is still finishing can still be lost when the form redraws (existing issue); dropping behaves the same as choosing.
- Test: test/test-mf-173-drag-drop-uploads.js.

## Agent commission: CLA staff can overwrite the amount on the task (MF-174)
- **Status:** In review (pull request open, no database change). Matt Landsberg, email "Portal Test Feedback Dec 22" (Gmail 1a29eaf7466c95e0, Dec 22 2026 11:56 AM ET), confirmed 1:56 PM ET (Gmail 1a29f1ce7245feea): "anyone on the CLA side should be able to overwrite it", and the change must be in the logs. Tracker row 704, file MD-26-97814.
- **How it should work:** a processor (and anyone on the CLA side) can change the Commission ($) amount on an agent's Commission information task, and the change is logged.
- **What's built:** front end only. CLA staff who may change that side's Agent fees (Processor, Preprocessor, Admin, Super admin; since MF-075 a Preprocessor can edit Agent fees on any file, assigned or not) can type Commission ($) on the task. Saving the task saves the same single Agent fees amount through the same Agent fees save, so the task, Total commission, Agent fees and Accounting stay in step. The Agent fees Change history records who, when, the old amount and the new amount, once per real change. If the agent confirmed the fees, staff must type a reason, as in the Agent fees box. If someone else changed the amount after the page was opened, an untouched box keeps their amount, and a staff change is refused with a reload message. Rule 27 review fix: every save from the task (staff and agent) is built from a fresh Agent fees read made at save time, changing only the commission amount, so another person's admin fee or other fee changes made after the page opened are kept; if that read fails, nothing is saved. If the agent confirmed the fees after a staff page opened, staff are told to reload and enter a reason. This reverses the Dec 7 2026 design (task box read-only for staff).
- **Decisions / defaults to confirm with Matt at test:** the task box writes the same amount as Agent fees; Agent fees stays for staff. Sales Person / Sales Team stay view-only (they cannot open or fill the task). A TC cannot fill this task because it holds masked bank details, so a TC still changes the amount in Agent fees. A commission entered with a split, base or additional amount stays read-only on the task. The log is the Agent fees Change history, not the file Activity tab.
- **Missing:** not checked signed in on TEST yet.
- Test: test/test-mf-174-staff-commission-overwrite.js.

## E-signature: date and time stamp next to each signature (MF-175)
- **Status:** In progress, open pull request (no database change; the esign-room edge function must be redeployed for TEST). Matt Landsberg, email "Portal Test Feedback Dec 22" (Gmail 1a29eaf7466c95e0, Dec 22 2026): "e-signature should auto stamp the date and time the document was signed."; confirmed Dec 22 2026 1:56 PM ET (Gmail 1a29f1ce7245feea): "both" (the portal's signing and the CLA e-sign site). Tracker row 705.
- **How it should work:** each signature on the completed PDF shows the date and time that person signed, in Eastern time with EST or EDT, taken from the server's recorded signing time and not editable by the signer. It matches the certificate. Several signers each get their own time. The stamp does not cover the signature or document text. Existing Date signed boxes keep working. Documents already completed are not changed.
- **What's built:** the completed-PDF maker (`js/data/esign-done-pdf.js`, and its exact copy in the esign-room edge function) prints the stamp next to each filled Sign here box. It goes just under the box when that space is clear, otherwise above, to the right or left, or a little farther; if nowhere nearby is clear it goes inside the bottom of the box and the signature moves up. The document's own text and lines are read from the page so the stamp avoids them. The portal and the CLA e-sign site share this maker and the same edge function.
- **Missing:** not on TEST until the PR merges and the esign-room edge function is redeployed (Rule 27 review needed). While signing, the signer still sees the Date signed box filled from their own device's date; the stamp itself is only added to the completed PDF.

## Messages: Buyer/Seller choose whether to notify the Preprocessor (FF-137)
- **Status:** Revised, in review (pull request 701 open, not merged). Francis Santos, Dec 21 2026 (Gmail 1a29a1dc074a6c06); confirmed option B, Dec 21 2026 (Gmail 1a29ae7aaf913580). Revised for Francis's decision, Dec 22 2026 1:23 PM ET (Gmail 1a29efef24648e16): "Let's proceed with Option B, with one adjustment. We would like Preprocessors to retain the ability to view, read, and reply to all file conversations in case the assigned Processor is out of the office or unavailable."
- **How it should work:** in Messages (Conversations) > Start a conversation, a Client-Buyer or Client-Seller on a file that has a Processor and a different assigned Preprocessor sees an "Also notify <Preprocessor name> (Preprocessor)" checkbox, ticked to begin with. The helper line reads "This conversation is sent to the Processor on this file. The Preprocessor can still read it; tick the box to also notify them." Ticked: the Preprocessor is on the conversation and notified (FF-133 behaviour). Unticked: the Preprocessor is not added and is not notified of the first message or later replies, but can still read the conversation, as Preprocessors already can for every file conversation. A user with the Preprocessor role can reply in any file conversation they can read, even when not on it. With no Preprocessor, or when the Preprocessor is the Processor, or on a file with no Processor yet (file inbox), the window is as before. Buyer Agent, Listing Agent, their TCs and CLA staff are unchanged.
- **Assumption (not decided by Francis):** a Preprocessor who replies in a conversation they are not on is added to it, so later replies notify them. Just reading never adds them.
- **What's built:** the checkbox and helper line in js/pages/dealmsgs.js; the reply box shown to a Preprocessor who is not on a conversation; mock adapter createThreadWithoutPreprocessor and joining a Preprocessor on reply; Supabase adapter calls to the new database functions; database file supabase/migrations/20261222193000_ff137_preprocessor_choice.sql (renamed from 20261221170000, which was never applied): new private skip table, new public.create_thread_without_preprocessor with the same checks as create_thread (and it drops the file's Preprocessor even if a buyer or seller lists them), the FF-133 trigger skips conversations in the skip table, and new public.preprocessor_reply, a narrow SECURITY DEFINER path only for the Preprocessor role and only where private.thread_member lets them read. The existing create_thread and the messages INSERT policy are unchanged. Rollback: supabase/rollbacks/20261222193000_ff137_preprocessor_choice.sql.
- **Missing:** a new independent SQL review (rule 27) of the revised database file, merge, applying the database file on TEST once, and Francis testing it on TEST. Test file: FL-26-97805 has a Processor, a different active Preprocessor, and a Buyer and Seller with logins (VA-26-97492 has no Preprocessor assigned).
- Test: test/test-ff-137-preprocessor-checkbox.js.

## Order Status: Buyer / Seller Info Received checked automatically when that side's tasks are done (MF-178)
- **Status:** In review (pull request open, database change, needs Rule 27 review). Matt Landsberg, email "Portal Test Feedback Dec 22" (Gmail 1a29eaf7466c95e0, Dec 22 2026 11:56 AM ET): "When the buyer's and seller's respective tasks are completed, auto-complete the milestones associated with those tasks (Buyer info received or seller info received)"; confirmed Dec 22 2026 1:56 PM ET (Gmail 1a29f1ce7245feea): "yes. If anything is incomplete, don't complete the milestone. The processor can choose to manually complete it." Tracker row 708.
- **How it should work:** when every task of the buyer's side on a file is completed, "Buyer Info Received" is checked automatically. Same for the seller's side and "Seller Info Received". If anything is incomplete, the milestone is not checked. The processor can still check it by hand.
- **What's built:** one database trigger on tasks (hosted) and the same rule in the mock adapter. "Buyer Info Received" is stored milestone index 2 and "Seller Info Received" index 3 (index 1, "EMD Receipt", only reads "Buyer info received" on the client tracker; that label is not changed). Every path that finishes a task is covered, including the client completing it themself. The activity log says "checked automatically". No notification or email is sent.
- **Decisions (defaults):** a side with no tasks, or only cancelled tasks, is not auto-completed. All tasks of that side on the file count, across co-buyers / co-sellers. Cancelled tasks are not outstanding. Blocked and in-progress tasks are incomplete. A task reopened or added later does not uncheck a completed milestone. A milestone the processor unchecks by hand is not re-checked until another task of that side is completed or cancelled. Existing files are not backfilled. Closed and Cancelled files are not changed. Manual checking and unchecking keep working.
- **Missing:** not merged, database file not applied, not checked on TEST. Matt to test.
- Test: `test/test-mf-178-auto-info-milestones.js`, `test/test-mf-178-auto-info-milestones-sql.sh`.

## Mobile file pages: unread messages count on the top Inbox / Messages button (MF-171)
- **Status:** Follow-up fix in review (no database change); PR 699 merged to TEST Dec 22 2026 but the badge did not show on hosted data. Matt Landsberg, email "Portal Feedback Dec 16" (Gmail 1a27febd80ca6c04, Dec 16 2026): "Move the New Messages notification to the tab newly added at the top, per instruction #3."; confirmed Dec 16 2026 3:49 PM ET (Gmail 1a2809e2634dba7c): "yes, keep the bell". Tracker row 678. Builds on MF-170.
- **How it should work:** on a phone, the file's New Messages / unread messages count appears on the new top Inbox tab button from MF-170, and the bell at the top stays.
- **What's built:** look only (JS shell + CSS). On a phone (860px and narrower), the top Inbox button next to This File shows the file's unread messages count as a small badge, the same count the Inbox entry in the This File menu already shows. It shows only when there is at least one unread message. The Inbox badge inside the This File menu stays, so opening This File still shows it. The top bell is unchanged. On a computer the top buttons stay hidden and the sidebar is unchanged. Transaction Coordinators, Client-Buyers, Client-Sellers and an agent who is also a buyer or seller use the light file layout, whose top Messages tab already shows the unread count, so that layout is unchanged.
- **Missing:** nothing known. The "N new message(s)" link on an agent's File Overview stays as it was. Matt to check the look on TEST.
- **Follow-up (Dec 22 2026):** after PR 699 went to TEST, a signed-in check of MD-26-97680 as Super admin on a phone-width screen showed no badge on the top Inbox button, while the This File menu's Inbox entry showed 11. Cause: the top button read only deal.unread, and hosted file reads do not carry deal.unread (the mock data does, which is why the first tests passed). On hosted data the menu's Inbox entry shows an empty count slot that is filled from counts.inbox after the page paints. Fix: when deal.unread is missing or 0, the top Inbox / Messages button gets the same count slot, and the existing counts step fills every inbox slot, so the top button shows the same number as the menu's Inbox entry, including when the count arrives after the first paint, changes after a conversation is read, and drops to zero (hidden). No new reads or page calls, no database change. When the file does carry deal.unread, the button shows it as before, with one badge only.
- Test: test/test-mf-171-mobile-inbox-badge.js (source checks) and test/test-mf-171-late-inbox-count.js (behaviour, boots the app shell on mock data).

## Documents: signed documents show under Received, not Sent (FF-125 follow-up)
- **Status:** In review (pull request open, no database change). Francis Santos, Dec 22 2026 12:39 PM ET (Gmail 1a29ed6b71d40274), after testing FF-125 on TEST as a Processor: "the 'Save to folder' option is only available under Sent Items. Could we please make this option available under the Received section instead of Sent Items?" Tracker row 656.
- **How it should work:** a completed signed document (the automatic "... - Completed.pdf", or the copy saved with "Save signed copy") shows under Documents > Received with "Save to folder", and no longer under Documents > Sent. All files keeps it.
- **What's built:** a document that is a signature request's signed / completed copy (signature_requests.signed_document_id) counts as Received for everyone, including the staff member who asked for the signature. The document that was sent for signature stays where it was. uploaded_by is not changed. Rows, totals, Show more, search and sort agree on the hosted paged list and in mock mode. On the Sent tab, "Save to folder" is hidden on document rows and in the Signatures list; the rest of the Signatures list is unchanged.
- **Missing:** not merged or checked on TEST. Francis to retest, including an actual move into a folder.
- **Speed:** All files and normal file loads make no extra call. Hosted Received and Sent make one small read by id of the file's signed copies, started as soon as the signature requests (already loaded by the page) arrive, alongside the page read.
- Test: `test/test-ff-125-signed-docs-received.js`.

## Documents: save received signed documents into a folder (FF-125)
- **Status:** In review (pull request open, no database change). Francis Santos, email "Move Received Signed Documents to Folders" (Dec 15 2026, Gmail 1a27a086fd178279); confirmed Fri Dec 18 2026 9:21 AM ET (Gmail 1a2898750c0e3ade): "When we receive signed documents, we have the option to manually save them in the appropriate folders based on the document type". Tracker row 656.
- **How it should work:** when a signed document comes back, staff can choose by hand to save it into one of the file's document folders, with a sensible folder suggested from the document type, and can pick any folder on the file. The signing record stays with the document.
- **What's built:** a "Save to folder" button on each received signed document in the Signatures list at the bottom of Documents, and on that signed document's own row in the Documents list. It opens "Save signed document to folder" with a list of Unfiled and every folder on the file. The folder is pre-selected from the document type or name (for example an addendum to 100 Processing or Contract & addenda, a payoff to 300 Payoffs and Invoices or Lender & payoff, a closing disclosure or ALTA to 450 Final Closing Documents or Closing), otherwise 500 Post Closing - Final Signed Docs, and the popup says which folder was suggested. Staff can pick any folder. Saving uses the existing move, which is logged in the file activity; only the folder of the signed copy changes, so the signature request, the signed copy link, the certificate and the signing record stay as they were. The page refreshes right away and Signatures shows the folder the signed document is in.
- **Roles:** Processor, Preprocessor, Transaction Coordinator, Admin and Super admin get the button. Client-Buyer, Client-Seller, Buyer Agent, Listing Agent, Sales Person and Sales Team do not, and the existing move refuses them.
- **Missing:** not merged or checked on TEST. Nothing is filed automatically; Francis asked for a manual choice. Signed documents that were uploaded by hand (not through Send for signature) are moved with the existing Folders tab Move form or Details > Folder.
- **Speed:** no new page reads; the button uses the documents, folders and signature requests the Documents page already loads.
- Test: `test/test-ff-125-move-signed-docs.js`.

## Task forms: keep an answer changed while "Save progress" is finishing (walkthrough fix)
- **Status:** In review (pull request open, not merged). Found by the TEST walkthrough on main (runs 50909288217 and 50969450732, Dec 21 2026), which blocks feature merges (AGENTS.md rule 9). Not from a team video or notes.
- **How it should work:** if someone changes an answer after clicking "Save progress" but before the page finishes drawing again, the change stays on the screen, unsaved, and the next Save saves it. It is never quietly put back to the old answer.
- **What's built:** after a successful "Save progress", the form remembers the answers it sent. When the redraw takes the old form away, anything changed since then is put back on the redrawn form of the same task. A save that fails, or a Mark complete, is unchanged. No database change.
- **Missing:** merge and a green TEST walkthrough.
- Test: `test/test-save-progress-keeps-edit-during-save.js`.

## My Agent Profile: Back to Dashboard button (NG-17)
- **Status:** In review (pull request open, not merged). Nathaly Guerrero, Selling Agent UAT Video 04; confirmed Dec 18 2026 8:55 PM ET (Gmail 1a28c0328e171d7a). Tracker row 700.
- **How it should work:** on Profile Setting > My Agent Profile, agents see a clear "Back to Dashboard" button so they can return to their Dashboard without looking for the header or side menu. It works on a computer and on a phone.
- **What's built:** a "Back to Dashboard" button in the heading row at the top of My Agent Profile, using the portal's existing back button style. It is a plain link to #/dashboard (the agent's Dashboard), so any ?setup=1 or ?addCoordinator=1 flag on the profile address is dropped and no extra data is loaded by the button. On a phone it sits under the heading, full width and easy to tap. Screen only: no database change.
- **Missing:** not merged or checked on TEST. Other roles' Profile Setting and the Admin / Super admin "Edit agent profile" page are unchanged.

## Request Update: allow "General File Update" in the database topic check (NG-16 follow-up)
- **Status:** In review (SQL follow-up pull request open, not merged). Follow-up to NG-16 (PR 696, merged Dec 21 2026). Nathaly Guerrero, Selling Agent UAT Video 04; tracker row 699.
- **Why:** after PR 696 merged, the post-merge walkthrough on TEST failed when a client sent "General File Update". The TEST database limits `public.update_requests.topic` with the CHECK constraint `update_requests_topic_check`, which allowed only the six earlier topics. That constraint is not in the repo, so PR 696 and its test did not see it.
- **What's built:** database file `supabase/migrations/20261221163000_ng16_update_requests_topic_check.sql` drops that constraint if it exists and adds it back allowing the six earlier topics plus "General File Update" (the same list as UPDATE_TOPICS). No rows, policies, grants, functions or triggers change. Safe to run more than once.
- **Missing:** independent SQL review (rule 27), merge, applying the file on TEST once, and a green walkthrough.
- Test: `test/test-ng-16-general-file-update.js` (section 5 now checks the database file allows every UPDATE_TOPICS topic).

## Request Update: "General File Update" option (NG-16)
- **Status:** In review (pull request open, not merged). Nathaly Guerrero, Selling Agent UAT Video 04; confirmed Dec 18 2026 8:55 PM ET (Gmail 1a28c0328e171d7a). Tracker row 699.
- **How it should work:** the Request Update topic dropdown on the File Overview (Buyer Agent, Listing Agent) and the client's "Ask for an update" modal (Client-Buyer, Client-Seller) offer "General File Update" as well as the six earlier topics. "Note (optional)" stays as it is.
- **What's built:** "General File Update" added to the one shared topic list (UPDATE_TOPICS), which feeds every dropdown and the topic checks in the client modal and the mock adapter. Staff (Transaction Coordinator, Processor, Preprocessor, Admin, Super admin) see the topic on the request and answer it as before. No database change: the topic is stored as plain text and the server does not check it against a list.
- **Missing:** not merged or checked on TEST.
- Test: `test/test-ng-16-general-file-update.js`.

## Commission information task: dollar amounts as currency, internal template tag removed (NG-15)
- **Status:** In review (pull request open, no database change). Nathaly Guerrero, Selling Agent UAT Video 04 (Gmail 1a28b191113e3abb); confirmed Dec 18 2026 8:55 PM ET (Gmail 1a28c0328e171d7a). Tracker row 698.
- **How it should work:** on My Tasks > Commission information, Commission ($), Broker fee ($) and Total commission ($) show as currency ($16,500.00), like the money boxes on the new order screen, while editing and after saving. The internal text under the description (shown on screen as "· template commissions v3"; written "(view : template-commission-v1)" in the confirm-back) is removed.
- **What's built:** the three dollar boxes, and the saved answers view, show $X,XXX.XX; leaving a box the user typed in formats it; the total updates as currency while typing. Dollar answers are still saved as plain numbers, so saving, the total, Agent fees and the database checks are unchanged. A bad amount stays as typed and keeps its plain error. The "· template ..." part of the line under the description is left out on the Commission information task for every role; other tasks keep it (the walkthrough uses "template lender_info"). A literal "(view : template-...)" tag in a stored description is hidden on the task page and the Tasks list. Screen checks only; no database change.
- **Roles:** Buyer Agent, Listing Agent, Processor, Preprocessor, Admin, Super admin see the formatted boxes. Transaction Coordinator sees the formatted saved answers. Sales Person / Sales Team are told the answers are private, so there is nothing to format; they also no longer see the template tag.
- **Missing:** nothing known. Nathaly to check on TEST.
- Test: `test/test-ng-15-commission-currency-and-clean-desc.js`.

## Agent header: name only in the top-right corner (NG-14)
- **Status:** In review (PR open, no database change). Nathaly Guerrero, Selling Agent UAT Video 04; confirmed Fri Dec 18 2026 8:55 PM ET (Gmail 1a28c0328e171d7a). Tracker row 697.
- **How it should work:** in the top-right user header, a Real Estate Agent (Buyer Agent / Listing Agent) sees just their name, with no role label such as "Buyer Agent", "Listing Agent", "Buyer Agent + Listing Agent" or "Buyer Agent on this file", because an agent can be the Buyer Agent on one file and the Listing Agent on another.
- **What's built:** both header layouts (the standard dark top bar and the light client/TC top bar) leave out the small role label next to the name when the signed-in person is an agent. On pages outside a file, an outside login that holds Buyer Agent or Listing Agent on any file counts as an agent, unless they are using "View as Buyer / Seller" (MF-114). Inside a file, the file's own role decides, so the same person still sees "Client-Buyer on this file" on a file where they are the buyer. Staff, admins, the Transaction Coordinator (including an agent's TC labelled on a file) and clients are unchanged.
- **Missing:** nothing known. Nathaly to check on TEST.
- Test: `test/test-ng-14-agent-header-name-only.js`.

## Mobile file pages: Tasks, Inbox / Messages and Documents next to This File (MF-170)
- **Status:** In review (PR open, no database change). Matt Landsberg, email "Portal Feedback Dec 16" (Gmail 1a27febd80ca6c04, Dec 16 2026); confirmed Dec 16 2026 3:49 PM ET (Gmail 1a2809e2634dba7c): "every page in a file, every role". Tracker row 677.
- **How it should work:** Matt found Tasks, Emails and Documents hard to find on a phone. On a phone, those buttons go to the top of the screen, next to This File (where he drew Xs on his screenshot), on every page in a file, for every role.
- **What's built:** look only (JS shell + CSS). On a phone (860px and narrower), the file pages that use the This File button (Processor, Preprocessor, Admin, Super admin, Sales Person, Sales Team, Buyer Agent, Listing Agent) show Tasks (My Tasks for agents, as in their file menu), Inbox and Documents as buttons in the same row as This File, on every file tab and task page. They use the same links and names as the file menu, and the button for the page you are on is highlighted. The This File drawer still lists every file page as before. On a computer the new buttons are hidden and the sidebar is unchanged. Transaction Coordinators, Client-Buyers, Client-Sellers and an agent who is also a buyer or seller use the light file layout, which has no This File button; their pill tabs (Tasks / To-do list, Messages, Documents) are already at the top of every file page, so that layout is unchanged.
- **Missing:** the New Messages count on the new top button is MF-171 (separate PR). Matt to check the look on TEST.

## Agent registration and My Agent Profile: Brokerage name and License number required (NG-13)
- **Status:** In review (pull request open, not merged). Nathaly Guerrero, Selling Agent UAT Video 04 (Gmail 1a28b191113e3abb); confirmed Dec 18 2026 8:55 PM ET (Gmail 1a28c0328e171d7a). Tracker row 696.
- **How it should work:** on "Set up your agent account" (agent invite link) and on Profile Setting > My Agent Profile, Brokerage name and License number are required and show the portal's red asterisk. Creating the account or saving the profile without them is blocked with a plain message. Office phone, address and other contact info stay optional.
- **What's built:** red asterisks on Brokerage name and License number (the four earlier required fields now use the same red asterisk instead of a plain one), the "Brokerage and office (optional)" heading no longer says optional on the agent's form, a check in the form before Create my account, Save profile and auto-save, and new welcome wording on registration. Screen checks only: no database change, and the saved data and server checks are unchanged.
- **Missing:** not merged or checked on TEST. The Admin / Super admin "Edit agent profile" form is left as it was (Nathaly named only the two agent screens; that form has no License number). An agent whose saved profile has no brokerage or license must fill them in the next time they save My Agent Profile.
- Test: `test/test-ng-13-agent-required.js`.

## File Overview: compact Order Status bar and Closing Team (MF-167)
- **Status:** In review (PR open, no database change). Matt Landsberg, email "Portal Feedback Dec 16" (Gmail 1a27febd80ca6c04, Dec 16 2026); confirmed Dec 16 2026 3:49 PM ET (Gmail 1a2809e2634dba7c) with no exact sizes, so compact, readable sizes were chosen. Tracker row 674.
- **How it should work:** on the Processor / staff File Overview, the Order Status milestone bar and the Closing Team cards take noticeably less vertical space, so more of the file fits above the fold, on a computer and on a phone.
- **What's built:** look only (CSS). The Order Status box has less padding; the milestone circles are 17px (was 19px) with the labels 3px under them; the status dropdown and the edit pencil now sit on one line (the dropdown was full width and pushed the pencil onto a second line); the line under the milestones has less space above it. The staff Closing Team cards put a smaller round avatar (32px, 28px on a phone; was a 48px square) beside the name and role instead of above them, with tighter padding and gaps, and the Closing Team heading has less space around it. Measured on the mock portal, file MD-26-97262, Processor: Order Status 228px to 151px and Closing Team block 172px to 89px on a 1366px screen; 345px to 272px and 318px to 139px on a 390px phone. The Parties heading moves up about 170px (desktop) and 260px (phone).
- **Roles:** Processor, Preprocessor, Admin and Super admin see both changes. Sales Person and Sales Team see both (their Order Status has no hint line). Buyer Agent and Listing Agent see the more compact Order Status bar; their "Your closing team at CLA" cards (MF-160) are unchanged. Transaction Coordinators, Client-Buyers and Client-Sellers use their own overview pages, which do not show these sections, and are unchanged.
- **Missing:** nothing known. Matt to check the look on TEST.

## Notifications bell: file emails and message replies reach buyers, sellers and agents (FF-135)
- **Status:** In review ([PR 690](https://github.com/Johncoester/cla-portal-demo/pull/690) open, updated onto main; database file not applied). Database file passed Rule 27 review (APPROVED, [review comment](https://github.com/Johncoester/cla-portal-demo/pull/690#issuecomment-7853668096)). Tracker row 693. Francis Santos, Dec 18 2026 12:34 PM ET (Gmail 1a28a389e0135abc); confirmed 1:41 PM ET (Gmail 1a28a7562f93a4d0, "Number 1- yes"). Francis did not answer whether clicking the notification should open the thread; opening that conversation in Messages is the default used.
- **How it should work:** when a Processor sends a file email, or replies in a conversation, to the Buyer, Seller, Buyer Agent or Listing Agent, that person sees it in the top-right Notifications bell. Clicking the notification opens that conversation in the file's Messages tab.
- **What's built:** a database file adds a trigger on saved file emails (`deal_emails`). Each new file email writes one bell notification for every active buyer, seller, buyer agent, listing agent (or their TC) on that file whose email address is on the email's From, To, Cc or Bcc and who did not send it. The notification opens that email conversation in Messages, and opening that conversation clears it. In-portal message replies already wrote bell notifications, but linked to `#/deals/<file>/messages/<conversation>`, which is not a page (Messages is the `inbox` tab). New message notifications link to `#/deals/<file>/inbox/<conversation>`, and the bell opens older `/messages/` links as the Messages tab.
- **Missing:** not merged, and the database file is not applied on TEST. Emails saved before the database file is applied do not get a bell notification. CLA staff bell alerts for email are unchanged.
- Test: `test/test-ff-135-message-email-notifications.js`.

## Seller questionnaire: required fields (NG-8)
- **Status:** In review ([PR 684](https://github.com/Johncoester/cla-portal-demo/pull/684) open, updated onto main; database file not applied). Nathaly Guerrero, SellerRegistration.mp4 (Gmail 1a2847c7dea8a6af); confirmed Dec 17 12:26 PM ET (Gmail 1a2850aa6ce2d098). Tracker row NG-8 (row 685).
- **How it should work:** on My Tasks > Personal information, the seller's Citizenship, Date of birth, "Do you have an SSN or Tax ID?" (Yes reveals a required SSN / Tax ID), Currently getting divorced?, primary residence, homestead, tenants at/after closing, any vested owners deceased, in-state resident, name changed since purchase and ever declared bankruptcy show a red asterisk, and Mark complete is blocked with a clear message until each is answered. Survey, water service provider, water meter location, ground rent and front foot benefit stay optional. Save progress still saves partial answers.
- **What's built:** red asterisks on those questions for the seller (also when staff edit the seller's section on Tasks), the Yes/No SSN or Tax ID question in front of the existing SSN box (MF-110 save and masking unchanged; a saved SSN shows Yes), and the Mark complete check with highlighted fields and a message naming what is missing. Buyer Personal information unchanged.
- **Missing:** not yet checked on TEST. The Yes/No answer is saved with the other answers (seller_has_tax_id) once the database file is applied on TEST (database file passed Rule 27 review on Dec 17 2026; not applied on TEST yet). The deceased owner follow-up is NG-9.
- Spec: [docs/specs/ng-8-seller-required-fields.md](docs/specs/ng-8-seller-required-fields.md)

## Seller questionnaire: deceased owner's full legal name (NG-9)
- **Status:** In review (PR open, database file not applied). Nathaly Guerrero, SellerRegistration.mp4 (Gmail 1a2847c7dea8a6af); confirmed Dec 17 2026 12:26 PM ET (Gmail 1a2850aa6ce2d098).
- **How it should work:** on the seller's Personal information, answering Yes to "Any vested owners deceased?" shows a required "Deceased owner's full legal name" box (red asterisk) and a note asking for the death certificate. No or blank hides both.
- **What's built:** the two questions are added right after "Any vested owners deceased?" and show only on Yes. Mark complete is blocked while Yes is chosen and the name is blank; Save progress still saves partial answers. A database file adds the same questions to the stored templates so the name is saved (the database drops answers not on the template). The name shows for the processor on the Tasks tab, the completed read-only view and Intake by person.
- **Missing:** not yet merged or checked on TEST. The database file passed Rule 27 review and must be applied on TEST after merge.
- Spec: [docs/specs/ng-9-deceased-owner-name.md](docs/specs/ng-9-deceased-owner-name.md)

## Messages: the file's Preprocessor is CC'd on buyer, seller and agent conversations (FF-133)
- **Status:** In review ([PR 685](https://github.com/Johncoester/cla-portal-demo/pull/685) open; database change `supabase/migrations/20261217152000_ff133_messages_autocc_preprocessor.sql`, Rule 27 approved Dec 17 2026). Francis Santos (Processor), email Dec 17 2026 12:43 PM ET (Gmail 1a2851a79cc9e12d, buyer on VA-26-97492); confirmed with all answers Dec 17 1:27 PM ET (Gmail 1a28542a12042a09).
- **How it should work:** when a buyer, seller or agent starts a conversation in Messages, the file's Preprocessor is CC'd automatically. There is no CC picker. The Start a conversation window shows "CC <Preprocessor> (Preprocessor)" under the To line.
- **What's built:** the CC line in the Start a conversation window for a buyer, seller, buyer agent, listing agent or agent TC, only when a Preprocessor is assigned, a Processor is assigned, and the two are different people. A BEFORE INSERT trigger on `public.messages` adds the Preprocessor to the new conversation, so they see it, can reply and get its notifications. The mock data follows the same rule.
- **Missing:** not yet merged, and the database file is not applied on TEST yet. Conversations started before this change are not updated. A file with no Processor yet (CLA Title file inbox, MF-111) and conversations started by CLA staff are unchanged.
- Spec: [docs/specs/ff-133-messages-autocc-preprocessor.md](docs/specs/ff-133-messages-autocc-preprocessor.md). Test: `test/test-ff-133-messages-autocc-preprocessor.js`.
- **Follow-up (Dec 18 2026):** on TEST, Demo Buyer on DEMO-100 saw "CC Preprocessor (Preprocessor)" instead of "CC Riley Demo (Preprocessor)". Buyers, sellers and agents cannot read CLA staff profile rows (unless that staff member is also a contact on the file), so the file read leaves the Preprocessor's name blank for them; real buyers, sellers and agents on TEST are affected the same way. The Start a conversation window now fills the missing name from reads those roles already have: the agent's recipient list (no extra call) or, for a buyer or seller, the file's CLA team (`file_cla_team`, the read their Overview uses). No database change. Follow-up PR: not merged yet.

## Company on an agent's client page (JN-CRM-DEAL-PARTIES-2)

**How it should work.** On CRM Clients, each row shows the client's company. Opening an agent, such as Marcus or Priya, shows that same company. A company that is already a CRM company is a link to it. A company that was only typed shows as text. A buyer with no company stays blank.

**Status: In progress.** Janine Santos confirmed this on Dec 2 2026 (Gmail 1a238fe14b72bd88). Tracker Requests row 550. No database file. Not Live until someone checks an agent's client page on TEST. Pull request: [PR 688](https://github.com/Johncoester/cla-portal-demo/pull/688).

**What's built**

- The Clients list and the client page use the company already on the client read: the linked CRM company name, then the typed company.
- A link is shown only when there is a company to open. A blank stays blank on the list and a dash on the page. It does not say null or undefined.
- Spec: [docs/specs/jn-crm-deal-parties-2.md](docs/specs/jn-crm-deal-parties-2.md).

**What's still missing**

- Not checked on TEST yet. Do not mark Live before that.

**Links**

- Spec: [docs/specs/jn-crm-deal-parties-2.md](docs/specs/jn-crm-deal-parties-2.md)
- Pull request: [PR 688](https://github.com/Johncoester/cla-portal-demo/pull/688)

**Decisions**

- No new read. The client list and the client page already return the company.
- The linked company name is the one shown when both a link and a typed name are present.
- Part 3 still does the saving of that link. This change only shows it.

## Processor alert: client won't attend closing or picks online settlement (NG-11)
- **Status:** In review (PR open). Tracker row 688. Nathaly Guerrero, SellerRegistration.mp4 (Gmail 1a2847c7dea8a6af); confirmed Dec 17 2026 12:26 PM ET (Gmail 1a2850aa6ce2d098): "alert the processor as soon as the client says they won't attend closing OR picks online settlement. Either answer should trigger it."
- **How it should work:** as soon as a buyer or seller saves Personal information with "Attending the closing?" = No, or "In-person or online settlement?" = Online, the file's processor gets a bell alert naming the client, Buyer or Seller, the file, and what they chose, linking to that task.
- **What's built:** the alert is sent when a save newly shows No or Online (progress save or complete). Saving the same answers again sends nothing; changing back to Yes / In person and later to No / Online sends a new alert. The file's preprocessor gets the same alert. The person who saved never gets their own alert. Demo mode does it in the browser data; TEST does it in the database with a trigger on saved task answers.
- **Database:** `supabase/migrations/20261217142500_ng11_closing_attendance_alert.sql` adds the trigger `tasks_closing_attendance_alert` on `public.tasks` (after update of form_data). Undo: `supabase/rollbacks/20261217142500_ng11_closing_attendance_alert.sql`. Needs Rule 27 review. Not applied on TEST yet.
- **Missing:** buyers are not asked "In-person or online settlement?" (seller-only question), so a buyer can only trigger it with No. A closing proposal of "Remote (online)" or a seller scheduling choice of remote online notarization already sends the processor the usual proposal notice, but not this alert. Not checked on TEST yet.
- Test: `test/test-ng11-closing-attendance-alert.js`.

## Seller questionnaire: "If applicable" on ground rent and front foot benefit (NG-7)
- **Status:** In review (PR open, no database change). Nathaly Guerrero, SellerRegistration.mp4 (Gmail 1a2847c7dea8a6af); confirmed Dec 17 12:26 PM ET (Gmail 1a2850aa6ce2d098). Tracker row NG-7 (row 684).
- **How it should work:** on My Tasks > Personal information, the seller's "Subject to ground rent?" and "Subject to front foot benefit?" show "If applicable" in small text next to the label, so sellers outside Maryland are not confused. Both stay optional.
- **What's built:** the small "If applicable" note beside both labels on the seller's form (also when staff edit the section on the Tasks tab), on the read-only answers of a completed task, and on Tasks > Intake by person. Display only; stored labels, answers and validation unchanged.
- **Missing:** not yet checked on TEST.
- Spec: [docs/specs/ng-7-if-applicable.md](docs/specs/ng-7-if-applicable.md)

## "Your Agent" card on the client home and Overview (NG-5)
- **Status:** In review (PR open, no database change). Nathaly Guerrero, Dec 17 2026 9:51 AM ET seller video (Gmail 1a2847c7dea8a6af); confirmed Dec 17 12:26 PM ET (Gmail 1a2850aa6ce2d098). Tracker row 682.
- **How it should work:** on a buyer's or seller's Open Orders page and on the file Overview, the agent card should not look like the client's own account. The "YOUR AGENT" label is bold, and the card is a compact box on the right, like the other file tabs.
- **What's built:** Open Orders (client home) shows the agent card in a 260px column on the right instead of a wide bar above the orders. The file Overview keeps the client's greeting and tabs full width on top, then shows the Overview content on the left and the agent card on the right. The "YOUR AGENT" label is bold, slightly larger and underlined. On a phone or tablet the card goes under the client's own content, not above it. The other file tabs are unchanged.
- **Missing:** not yet checked on TEST. NG-6 to NG-11 are separate items.
- No extra page calls: the same agent data already loaded for the card.

## Task Grid colors: red box for overdue, orange X for due soon (MF-166)
- **Status:** In review (PR open, no database change). Matt Landsberg, "Portal Feedback Dec 16" (Dec 16 2026 12:34 PM ET, Gmail 1a27febd80ca6c04); confirmed Dec 16 3:49 PM ET (Gmail 1a2809e2634dba7c); color questions answered Dec 17 9:40 AM ET (Gmail 1a28472bc7513e01). Tracker row MF-166.
- **How it should work:** an overdue task (past its own due date) shows as a filled red box, replacing the MF-078 colors. A due-soon task (its own due date is coming up, not settlement) shows as an orange X. The red box is used on every list where tasks are overdue.
- **What's built:** Task Grid party cells show a filled red square for overdue and an orange X for due soon; the file's Tasks tab rows are red for overdue and orange for due soon, with the red box or orange X beside the due date. The Open Tasks list, All tasks list, Work queue, dashboards' task lists, Open Orders "N overdue" label, Intake by person and the buyer / seller home cards show overdue with a filled red box.
- **Decisions pending Matt's confirmation:** due soon = due today or within the next 3 days (`DUE_SOON_DAYS`); overdue starts the day after the due date (`OVERDUE_AFTER_DAYS`), dropping the old 7-days-past rule.
- **Missing:** not merged, not on TEST; Matt to confirm the two defaults.
- Spec: [docs/specs/mf-166-task-colors.md](docs/specs/mf-166-task-colors.md)

## Red asterisks on required fields (NG-4)
- **Status:** In review (PR open, no database change). Nathaly Guerrero, Dec 16 2026 buyer video (Gmail 1a27fcde5cfd85ad); confirmed "Yes, confirmed" Dec 16 12:33 PM ET (Gmail 1a27feaf9bd7d706).
- **How it should work:** "Set up your portal login" and every other buyer and seller form show a red asterisk next to every field that is required.
- **What's built:** red asterisks on the six login setup fields, on the seller mortgage list, and on required fields of Share Access, Ask for an update, Profile Setting, New Conversation, Start a conversation, Reply, Upload documents (document type), Document details (name) and the sign-in / password pages. Plain black asterisks on the public closing-time links and the e-sign page are now red. Display only; no validation changed.
- **Missing:** not yet checked on TEST. The Social Security number on Personal information is NG-8 (waiting on Nathaly).
- Spec: [docs/specs/ng-4-required-asterisks.md](docs/specs/ng-4-required-asterisks.md)

## Phone numbers with dashes (NG-3)
- **Status:** In review (PR open, no database change). Nathaly Guerrero, 12/16/2026 video; confirmed Dec 16 11:01 AM ET (Gmail 1a27f96413c61b79).
- **How it should work:** on the new order screen, a phone typed with dashes (305-555-1234) is accepted, and a number typed without dashes is shown as 305-555-1234.
- **What's built:** typing already formatted every phone box. Now a pasted phone, a phone filled in by the browser, and a phone box the user leaves are also shown as xxx-xxx-xxxx, on every screen with a phone box. A pasted (305) 555-1234 is no longer cut short in boxes limited to 12 characters. Saved as xxx-xxx-xxxx, as before.
- **Missing:** not yet checked on TEST. Extensions (x123) are still not accepted, as before.
- Spec: [docs/specs/ng-3-phone-dashes.md](docs/specs/ng-3-phone-dashes.md)

## Link a saved company to the CRM (DEAL-PARTIES-3)

**Status: In review.** Tech lead review, tracker row 551. Not Live. [Pull request 666](https://github.com/Johncoester/cla-portal-demo/pull/666) is updated for Janine's confirm-back (Gmail msg 1a27ffba86c2ac0f, Dec 16 2026). The database file has not been applied on TEST.

**How it should work.** Saving a file contact or another company (an HOA, a payoff lender, a utility, and the other company types) ties a Realtor, a Lender, or a mortgage broker to the CRM company of the same name. If none exists, one is added with no owner and no state. An archived match is reused. A buyer, a seller, or a transaction coordinator contact is left alone. A Preprocessor or a Transaction Coordinator staff login still saves without a CRM company. A failed link does not block the save. CRM Companies gains a new type, Mortgage Company. Existing rows are not rewritten.

**What's built**

- The link runs in the database when the contact or other company is saved. A mortgage broker is linked as the new type Mortgage Company, which is added to the kind check, the Company Type list, the mass update type check, and the screen list in `js/data/crm.js`.
- A Processor still cannot type a CRM company id by hand.
- A signed-in person cannot mark a company as created by this link. A blank state is allowed only on those new rows. Janine confirmed that on Dec 16 2026. The order's state is not copied.
- Spec: [docs/specs/deal-parties-3.md](docs/specs/deal-parties-3.md).

**What's still missing**

- Rule 27 review of the updated pull request, then merge and apply on TEST. Do not mark Live before that.
- Item 5 is pending Janine's clarification. For now, ground-rent holders and "other company" do not link or create a CRM company.

**Links**

- Spec: [docs/specs/deal-parties-3.md](docs/specs/deal-parties-3.md)

**Decisions**

- Janine, Dec 16 2026 (Gmail msg 1a27ffba86c2ac0f): blank State is OK on link-created companies; buyer and seller entities are not CRM companies; archived matches link; mortgage broker companies are saved as a new type "Mortgage Company"; ground rent and other company are not saved as Other.
- Realtor becomes a brokerage. Lender, loan officer and lender TC become a lender. Mortgage broker becomes Mortgage Company. Payoff lender, HOA, HOA management, and utility use those CRM kinds. Ground rent and other company do not link for now.

---
## Move or delete several CRM email templates (JN-CRM-TEMPLATES-2)

**Status: In progress.** Asked by Janine Santos. Tracker JN-CRM-TEMPLATES-2. Not Live. Nothing is on TEST. The database file is in the repo and has not been applied.

**How it should work.** On CRM, Templates, each template row has a checkbox, and the header has a select-all checkbox. When one or more are selected, Move to Folder and Delete appear. Move puts the selected templates into one folder that already exists. Delete removes them for good, after a window that shows how many and says this can't be undone. A person can move or delete only a template they are already allowed to edit. The others stay, and the page says which ones and why. The ticks clear and the list refreshes.

**What's built**

- The checkboxes and the two actions, in the same style as the Leads, Clients and Deals selection bar.
- A Processor does not see the checkboxes. Retire is still there for hiding one template.
- Move and delete each use one database call for the whole selection.
- Spec: [docs/specs/jn-crm-templates-2.md](docs/specs/jn-crm-templates-2.md).

**What's still missing**

- The database file applied on TEST, and a check there. Not Live until that. Do not apply it to production.

**Links**

- Spec: [docs/specs/jn-crm-templates-2.md](docs/specs/jn-crm-templates-2.md)
- Pull request: [PR 661](https://github.com/Johncoester/cla-portal-demo/pull/661)

**Decisions**

- Delete is permanent. It is not Retire. The stored file stays, so a copy that shares that file is not broken. A drafted email stays, and it no longer points at the deleted template.
- The delete rule is the same check the template update rule already uses (`crm_email_templates_update`): a CRM editor who made the template, or an admin, and only a shared folder or their own folder. No new helper function.

---

## Email: attachments shown as clear chips (MF-172)
- **Status:** In review (PR open, no database change). Matt Landsberg, email "Portal Feedback Dec 16" (Gmail 1a27febd80ca6c04, Dec 16 2026 12:34 PM ET); confirmed "yes" Dec 16 2026 3:49 PM ET (Gmail 1a2809e2634dba7c). Tracker row 679.
- **How it should work:** attachments on an email are easy to see, for all users. The old "Attachments: ..." line was small and lost among the text.
- **What's built:** on the file Email tab and in the Gmail thread view in Messages, each email with attachments shows a bold "Attachments (n)" label and one bordered chip per file, then the existing "Documents (CLA staff only)" note. Each chip opens the file's Documents tab, the same place the old line's Documents link went. Matt picked no design, so chips were chosen.
- **Missing:** a chip does not open the file directly, because the email list only carries attachment names. Open question from the ticket: whether portal messages (not emails) need the same. Not merged, not on TEST yet.
- Tests: test/test-mf-172-email-attachments-visible.js.

## Agreements: wire awareness checkbox only for buyers and sellers (MF-169)
- **Status:** In review (PR open, no database change). Matt Landsberg, email "Portal Feedback Dec 16" (Gmail 1a27febd80ca6c04, Dec 16 2026 12:34 PM ET); confirmed "yes" Dec 16 2026 3:49 PM ET (Gmail 1a2809e2634dba7c). Tracker row 676.
- **How it should work:** agents no longer get the wire awareness checkbox (the "I have read and understand the Wire Fraud Warning" box on Agreements). Buyers and sellers keep it.
- **What's built:** on the Agreements tab, a Buyer Agent or Listing Agent still sees the Wire Fraud Warning text, but not the "Please read and acknowledge" pill, the checkbox or the Acknowledge button for it. Privacy Notice and e-consent are unchanged for agents. The wire warning no longer counts in the agent's pending agreements (Agreements tab count and the overview notice). Buyers and sellers, and anyone who is a buyer or seller on the file, are unchanged. CLA staff keep the "Who has acknowledged" table.
- **Decision to confirm:** Matt did not say whether transaction coordinators count as agents. For now a TC is treated like an agent. In practice a CLA Transaction Coordinator is staff and was never asked to acknowledge, so nothing changes for them on screen.
- **Missing:** the database still accepts an acknowledgement from an agent if one is sent directly; only the screen changed. Not merged, not on TEST yet.
- Tests: test/test-mf-169-wire-checkbox-clients-only.js.

## Order Status: remove the Wire/Cash to Close Awareness milestone (MF-168)
- **Status:** In review (PR open, no database change). Matt Landsberg, email "Portal Feedback Dec 16" (Gmail 1a27febd80ca6c04, Dec 16 2026 12:34 PM ET); confirmed "yes, staff included" Dec 16 2026 3:49 PM ET (Gmail 1a2809e2634dba7c). Tracker row 675.
- **How it should work:** the "Wire/Cash to Close Awareness" step is gone from the Order Status bar for every user, CLA staff included. The wire awareness checkbox on Agreements covers it now. The "X of N complete" count adds up over the steps that are shown.
- **What's built:** display only. The Order Status bar (staff, sales, agents) leaves out the wire step and reads "X of 10 complete", counting only the shown steps (a checked wire step is not counted). The buyer / seller and Transaction Coordinator closing-progress views leave it out too, and their rings, "step N of M" line and step numbers count the 10 shown steps. The bar uses 10 columns on a computer (5 on a phone, as before).
- **Decision:** the stored list (STAGES), deals.stage and the saved milestones_done set keep all 11 steps and their indexes, so reports and the database are unchanged and nothing needs a migration.
- **Missing:** nothing known. Not merged, not on TEST yet.
- Spec: [docs/specs/mf-168-remove-wire-milestone.md](docs/specs/mf-168-remove-wire-milestone.md). Tests: test/test-mf-168-remove-wire-milestone.js; MF-123 ring / overview checks updated (rule 5, explained in the PR).

## Assigned sales logins see the names in the file's conversations (MF-163b)
- **Status:** Built (SQL; for John's rule 27 review, not merged, not applied). Follow-up to MF-163 (PR 654, tracker row 652), asked by John Dec 15 2026 9:14 AM ET; source Matt Landsberg's email Dec 14 2026 3:58 PM ET (Gmail 1a27659a51e4f60c), confirmed Gmail 1a2769b722dc05be.
- **What's built:** public.thread_people (names and roles of the people in conversations) uses the same rule as private.thread_member after MF-163: a Sales Person / Sales Team login assigned to the file (deal_sales_people) gets the names, so the Inbox no longer shows them blank.
- **Database:** supabase/migrations/20261215110000_mf163b_thread_people_sales.sql (drift-checked against TEST's Dec 15 body; rollback restores it exactly). No client change. Test: test/test-mf-163b-thread-people-sales-sql.sh (25 checks).

## Closing Appointment: Signing address for a Mobile notary proposal (FF-132)
- **Status:** In review (PR open; database change `supabase/migrations/20261217150000_ff132_mobile_notary_signing_address.sql`, needs a Rule 27 review). Francis Santos (Processor), email Dec 17 2026 12:52 PM ET (Gmail 1a2852264d1785d1, file VA-26-97492); confirmed with answers Dec 17 1:27 PM ET (Gmail 1a28542a12042a09).
- **How it should work:** on Closing Appointment > "Propose a closing time", picking Where = Mobile notary shows a separate required Signing address field (red *), which starts blank and is not pre-filled with the property address. For any other place it is hidden and not needed. The processor sees the signing address on the proposal on the file and in the "proposed a closing time" notification; the buyer or seller sees it on their own proposal.
- **What's built:** the field in the "Propose a closing time" window (Buyer, Seller, Buyer Agent and Listing Agent all use that window; staff cannot propose). Blank is blocked in the window and by the database function. New column `closing_proposals.signing_address`; `propose_closing` takes an optional `p_signing_address`. The processor's Schedule / Change the scheduled closing window (FF-063 #3) is unchanged.
- **Missing:** not yet checked on TEST; the database file is not applied on TEST yet. Confirming a Mobile notary proposal does not copy the client's signing address into the processor's scheduled-closing notary address (the processor still types it there, as before).
- Spec: [docs/specs/ff-132-mobile-notary-signing-address.md](docs/specs/ff-132-mobile-notary-signing-address.md)
## Payoffs: auto-save updates the Settlement Statement (FF-129)
- **Status:** In review (PR open, no database change). Francis, email Dec 16 2026 1:48 PM ET (Gmail 1a2802fd2d92a272); confirmed Dec 16 2:29 PM ET (Gmail 1a280548d4515d95).
- **How it should work:** on Accounting > Payoffs, a change to a payoff field saves by itself, without clicking Save payoff, and the Settlement Statement payoff line updates.
- **What's built:** debounced auto-save (700 ms after the last change, or when leaving the field) through the existing savePayoff path; Saving… / Saved / Not saved status; invalid input is not saved and shows its message; pending saves flush when leaving the page; Save payoff stays as a manual fallback.
- **Missing:** not yet checked on TEST.
- Test: `test/test-ff-129-payoff-autosave.js`. Spec: [docs/specs/ff-129-payoff-autosave.md](docs/specs/ff-129-payoff-autosave.md)

## Payoffs: additional charge description is required (FF-130)
- **Status:** In review (PR 673 open, no database change). Francis Santos, email Dec 16 2026 1:48 PM ET (Gmail 1a2802fd2d92a272); confirmed Dec 16 2:29 PM ET (Gmail 1a280548d4515d95): "Description should be required so the amount will be added on the total".
- **How it should work:** on Accounting > Payoffs > Line Items, an additional charge that has an amount must have a description, so every charge is counted in the total payoff.
- **What's built:** the "Additional charge description" heading has a red asterisk. A charge with an amount but no description shows a red box and "Enter a description for this additional charge.", plus a message under the list. Save payoff stops until the description is filled in. While typing, the live Total Due counts the charge right away instead of freezing at the old number. Once saved, every charge counts in the total payoff and on the Settlement Statement payoff line.
- **Missing:** not yet checked on TEST or role by role. From the code, Payoffs is open only to staff who run orders, so agents and clients don't see this page.
- **Decisions:** an existing saved charge with a blank description is still counted in the total; if someone edits that payoff, Save asks for the description before saving again. Nothing is dropped.
- Test: `test/test-ff-130-charge-description.js`. Spec: [docs/specs/ff-130-charge-description-required.md](docs/specs/ff-130-charge-description-required.md)

## Payoffs: a blank To date gives $0.00 additional interest (FF-131)
- **Status:** In review (PR 672 open, no database change). Francis, email Dec 16 2026 1:48 PM ET (Gmail 1a2802fd2d92a272); confirmed Dec 16 2:29 PM ET (Gmail 1a280548d4515d95).
- **How it should work:** on Accounting > Payoffs > Calculate Additional Interest, a blank TO date means 0 days and $0.00 additional interest, so the Total Due and the Settlement Statement payoff line do not include interest.
- **What's built:** a blank TO no longer borrows the good-through date or the closing date. FF-128 (both dates entered, signed days) is unchanged; a blank FROM still defaults to the interest date.
- **Missing:** not yet checked on TEST. A payoff saved earlier with a blank TO keeps its old Settlement Statement line until it is saved again.
- Spec: [docs/specs/ff-131-blank-to-date.md](docs/specs/ff-131-blank-to-date.md)

## Orders: EMD split into Initial Deposit and Additional Deposit (NG-1)
- **Status:** In review (PR open). Nathaly Guerrero, video 12/16/2026; confirmed by email "Yes, this is correct" Dec 16 2026 11:01 AM ET (Gmail 1a27f96413c61b79).
- **How it should work:** the one EMD amount becomes two fields, Initial Deposit and Additional Deposit. The existing EMD amount is the Initial Deposit, so existing files keep their value. Wherever a total EMD is used (TC dashboard Outstanding / overdue EMDs, settlement / accounting Deposit, cash to close, the client / agent EMD box), the total is Initial + Additional.
- **What's built:** both fields on Place Order (and its review), Edit order details, Accounting > Basic Info > Earnest money, and the TC Contract info window. New column deals.emd_additional_amount, readable like emd_amount (MF-156b column grants). "No EMD" sets both to 0. A refinance has neither.
- **Missing:** the database file is not applied on TEST yet. The agent's own "Earnest deposit amount" task answer stays one amount. Money input formatting is NG-2.
- **Database:** supabase/migrations/20261216130000_ng1_emd_additional_deposit.sql (rollback supabase/rollbacks/20261216130000_ng1_emd_additional_deposit.sql). Tests: test/test-ng1-emd-split.js, test/test-ng1-emd-additional-sql.sh.
- Spec: [docs/specs/ng-1-emd-initial-additional-deposit.md](docs/specs/ng-1-emd-initial-additional-deposit.md)

## Place Order: money boxes show $ and cents (NG-2)
- **Status:** In review (PR open, no database change). Nathaly Guerrero, video Dec 16 2026; confirmed "Yes, this is correct" (Gmail 1a27f96413c61b79).
- **How it should work:** on the new order screen, money boxes (purchase price, loan amount, EMD, agent fee amounts) keep commas while typing and show $X,XXX.XX when the user leaves the box, the way Qualia does.
- **What's built:** new helper js/data/money-dollars.js, used by app.js and the draft restore in ordernew.js. Display only; the stored number is unchanged. Test: test/test-ng-2-money-dollars.js.
- **Missing:** not yet checked on TEST. NG-1's Initial / Additional Deposit boxes should use data-money inside #nof to get the same format.
- Spec: [docs/specs/ng-2-order-money-format.md](docs/specs/ng-2-order-money-format.md)

## Payoffs: additional interest follows the From and To dates (FF-128)
- **Status:** In review (PR open, no database change). Francis, email Dec 15 2026 4:08 PM ET (Gmail 1a27b89c15948d86); confirmed Dec 16 9:35 AM ET (Gmail 1a27f478a248fa38).
- **How it should work:** on Accounting > Payoffs > Calculate Additional Interest, days = TO - FROM. TO earlier than FROM gives a negative adjustment that reduces the payoff; TO later gives a positive one. The adjusted Total Due carries to the Settlement Statement / CD payoff line on save.
- **What's built:** the "TO date is before the FROM date" refusal is removed and the day count is signed (date-only math). Examples: 12/28 to 12/24 at $9.79 = -$39.16; 12/29 to 12/15 at $30.15 = -$422.10. Same day = 0.
- **Missing:** not yet checked on TEST. A typed Additional Interest still overrides the calculated amount, as before.
- Spec: [docs/specs/ff-128-payoff-per-diem-dates.md](docs/specs/ff-128-payoff-per-diem-dates.md)

## Payoffs: Import From Commitment fills Recording Info (FF-127)
- **Status:** Built (PR open, no database change). Francis, email Dec 15 2026 3:02 PM ET (Gmail 1a27b4c94f1deed0); confirmed Dec 15 3:59 PM ET (Gmail 1a27b80ab8c2ed9a): with several Deeds of Trust, show a dropdown of original mortgagee and amount, then fill Recording Info from the one picked.
- **What's built:** the greyed-out Import From Commitment button on Payoffs > Recording Info now works for Processor, Preprocessor, Admin and Super admin. On click it reads the file's Deed of Trust requirements (Title, Schedule B-I): none gives a plain message, one fills straight away, several show a dropdown ("original mortgagee — $amount") and fill when one is picked. It fills only blank boxes (original mortgagee, trustee, amount, DOT date, date recorded, instrument #, book, page), never overwrites a typed value, leaves Cert of Title # and Doc # alone, and the user presses Save payoff. Nothing is read when the page opens.
- **Missing:** the payoff is not linked back to the requirement (title_item_id); satisfied or waived Deeds of Trust are listed too; Francis has not answered the Cert of Title # / Doc # question.
- Test: `test/test-ff-127-import-from-commitment.js`. Spec: [docs/specs/ff-127-import-from-commitment.md](docs/specs/ff-127-import-from-commitment.md)

## Sales people assigned to a file see the file's conversations (MF-163)
- **Status:** Built (PR open, waits for the Leader's rule 27 review; database file not applied). Tracker row 652. Matt Landsberg, email Dec 14 2026 3:58 PM ET (Gmail 1a27659a51e4f60c), confirm-back 1a2766fc5d520705, Matt confirmed with a correction Dec 14 5:10 PM ET (Gmail 1a2769b722dc05be): 'all CLA users assigned to the file and messages or emails.'
- **What's built:** a Sales Person or Sales Team login assigned to the file (Sales people on the file) now sees every conversation on that file, including messages to the processor, read-only (they still cannot post: view-only). Admins, Processors, Preprocessors and Transaction Coordinators already saw them; file emails were already readable by all CLA staff.
- **Database:** `supabase/migrations/20261215090000_mf163_sales_see_file_messages.sql` (one clause in `private.thread_member`; no table, grant or policy change). Rollback: `supabase/rollbacks/20261215090000_mf163_sales_see_file_messages.sql`.
- **Missing:** apply on TEST after review. Tests: `test/test-mf-163-sales-see-file-messages.js`, `test/test-mf-163-sales-see-file-messages-sql.sh`.

## File Overview: Call, Email and Message line up; small Edit button for Processor and Pre-processor (MF-159)
- **Status:** Built (PR open). Tracker row 648. Matt Landsberg, email Dec 14 2026 3:58 PM ET (Gmail 1a27659a51e4f60c), confirm-back 1a2766fc5d520705, Matt confirmed Dec 14 5:10 PM ET (Gmail 1a2769b722dc05be): 'yes' (Edit opens the picker to change the person).
- **What's built:** on the staff File Overview contact list, Call, Email and Message sit in the same columns on every row; an empty space keeps the column when one does not apply (for example no Message for a lender). Change processor / Choose pre-processor (and Change for an agent TC) are now a small Edit button in a fourth column that opens the same picker; screen readers still hear Change processor / Choose pre-processor.
- **Unchanged:** who can edit, the pickers and what they save; phones keep the stacked buttons.
- **Database:** none.
- **Missing:** nothing known. Test: `test/test-mf-159-overview-columns.js`.

## CLA e-sign site (ESIGN-SITE-1)

**How it should work.** A separate signing site (esign.clatitle.com) on the portal's own e-sign:
- Invited users (HR, for example) upload any PDF, drag the Sign here boxes onto it and email it to anyone for signature.
- Signers need no account.
- Documents are kept per user, and Admins see everyone's.

Full spec: [docs/specs/esign-site.md](docs/specs/esign-site.md).

**Status: In progress.** Asked by John Coester, Dec 15 2026 (chat with Claude). Built by Claude. Pull request: [PR 662](https://github.com/Johncoester/cla-portal-demo/pull/662).

**What's built**

- esign.html: sign in (portal logins work), Forgot password, the two-step code for those who turned it on, and the invite link to choose a password.
- My documents: Send a document (PDF only, 50 MB), place fields and recipients by name and email, signing order, Download, Download signed copy, Certificate and Cancel request.
- Admins: Everyone's documents; Users (invite by email, remove, cancel an invite).
- Database: requests with no order; documents in each user's own folder, closed to everyone but the owner and Admins; the invite emails; the portal's own request functions refuse order-less requests.

**What's still missing**

- Apply the database file on TEST and redeploy accept-invite, esign-room and outbox-send. Add the reset URL in Supabase Auth.
- John: the Cloudflare redirect for esign.clatitle.com.
- CLA templates (ESIGN-SITE-2).

**Decisions**

- The same TEST project, logins, signing page and completed copy as the portal; no separate system.
- E-sign administrators are their own list, starting with John ("Only me, plus anyone I add"). Portal admins and "View as" do not reach the site's documents.
- People new to CLA get an outside login.

---
## Reading a message clears its bell notification (MF-155)
- **Status:** Built (PR open). Tracker row 644. Matt Landsberg, email of Dec 14 2026 3:58 PM ET (Gmail 1a27659a51e4f60c), confirm-back 1a2766fc5d520705, Matt confirmed Dec 14 5:10 PM ET (Gmail 1a2769b722dc05be): "both" (the bell and the number on the Messages tab).
- **What's built:** when anyone opens a conversation, that person's unread "New message" bell notifications for it are marked read and the bell number updates at once. The Messages tab number already dropped when a conversation was read (FF-070); it still does.
- **How:** `markThreadRead` also updates `notifications` (own rows only, kind message, link ending in the conversation id); `app.js` recounts the bell on the existing `cla:thread-read` event. No database change: the existing notifications update rule already limits it to the person's own rows.
- **Missing:** nothing. Test: `test/test-mf-155-read-clears-bell.js`.

## Two-step login with Google Authenticator (MFA-1)

**How it should work.** After their password, CLA staff enter a 6-digit code from Google Authenticator on their phone, so a stolen password alone cannot get into the portal. Anyone sets it up under Profile Setting. Admin > Two-Step Login shows who has set it up, resets a lost phone, and has the switch "Require two-step login for all CLA staff". Once it is on, staff who have not set it up must do so at their next sign-in, and the database refuses them until they enter the code. Buyers, sellers and agents are never made to use it.

**Status: In progress.** Asked by John Coester, Dec 14 2026 (worried about hacking; "Let's use Google"). Built by Claude. Pull request: [PR 636](https://github.com/Johncoester/cla-portal-demo/pull/636). Not Live until `supabase/migrations/20261214170000_staff_two_step_login.sql` is applied on TEST and someone signs in with a code there.

**What's built**

- Profile Setting > Two-step login: turn on (QR code or typed key, then the first code) and turn off (only while not required).
- Every sign-in of someone who set it up asks for the code first. Staff who must set it up see only the set-up screen.
- Admin > Two-Step Login: staff list with set-up status and last reset, Reset (lost phone) with a reason, and the switch. The switch starts off, and only an admin who signed in with a code can turn it on.
- The database treats a staff sign-in without the code as signed out once the switch is on (`private.effective_uid()`).
- A permanent record of every switch change and reset.

**What's still missing**

- Apply the database file on TEST (rule 4). Until then the Profile card and the admin page do not appear on the live site.
- Backup codes, text or email codes, and "remember this computer". A lost phone goes through an admin reset.
- The agent profile page has no two-step option yet.
- Turn on the requirement only after every staff member has set it up (the admin page counts who hasn't).

**Links**

- Spec: [docs/specs/two-step-login.md](docs/specs/two-step-login.md)
- Database file: `supabase/migrations/20261214170000_staff_two_step_login.sql`; rollback: `supabase/rollbacks/20261214170000_staff_two_step_login.sql`
- Tests: `test/test-two-step.js`, `test/test-two-step-sql.sh`

**Decisions**

- John, Dec 14 2026: use Google Authenticator. Any authenticator app works, because it is the standard 6-digit code.
- Required for CLA staff, optional for buyers, sellers and agents. The switch starts off, so nobody is locked out when it goes live.

---
## Scheduling Details box shows only the buyer's or seller's own side (MF-156d)
- **Status:** Built (PR open). Tracker row MF-156d. Follow-up to MF-156 (PR 653, merged). Matt Landsberg, email Dec 14 2026 3:58 PM ET (Gmail 1a27659a51e4f60c), confirmed Dec 14 5:10 PM ET (Gmail 1a2769b722dc05be); found in John's browser check Dec 15 2026.
- **What's built:** the Scheduling details box on a buyer's or seller's file showed an empty "Seller side" (or "Buyer side") heading with "Not scheduled yet" for the other side. A buyer or seller now gets only their own side's section. Agents, CLA staff and a person on both sides still see both sides. Display only, no database file.
- **Missing:** the database still sends the other side's columns until MF-156b (PR 655) is applied on TEST. Test: `test/test-mf-156d-own-side-panel.js`.

## Buyers and sellers see only their own side's scheduling details (MF-156)
- **Status:** Built (PR open). Tracker row 645. Matt Landsberg, email Dec 14 2026 3:58 PM ET (Gmail 1a27659a51e4f60c), confirm-back 1a2766fc5d520705, Matt confirmed Dec 14 5:10 PM ET (Gmail 1a2769b722dc05be): 'I think Scheduling Details. Final agreed closing date/time should NOT show on both sides. Each side only sees their own details.'
- **What's built:** a buyer (Client-Buyer) or seller (Client-Seller) gets only their own side's scheduling and signing details: the Scheduling Details button lists only their side, the Overview shows 'Your settlement' with their own date and time, and the Closing page's Scheduled closing card becomes 'Your settlement'. The file's agreed closing (date, time, place) and the other side's settlement agent / notary no longer reach their screens. The closing date shown to them is their own side's date when set, otherwise the order's settlement date.
- **Unchanged:** agents, an agent who is also a client, and CLA staff see what they saw before (Matt did not answer whether agents follow the same rule).
- **How:** one pure helper `js/data/own-side-only.js` applied to the file, list and header reads in both adapters.
- **Database:** none. The hosted deals row still carries both sides' columns to a client's browser (RLS is per row, not per column); hiding them at the database needs a SQL change (follow-up, not built).
- **Missing:** the 'Closing confirmed: <time>' bell notification and the closing-date request rounds still show the agreed time option to both sides. Test: `test/test-mf-156-own-side-scheduling.js`.

## The database stops sending the other side's scheduling to buyers and sellers (MF-156b)
- **Status:** Built (PR open, SQL; for John's rule 27 review, not merged, not applied). Follow-up to MF-156 (tracker row 645), asked by John Dec 15 2026 9:08 AM ET; source Matt Landsberg's email Dec 14 2026 3:58 PM ET (Gmail 1a27659a51e4f60c), confirmed Gmail 1a2769b722dc05be.
- **What's built:** signed-in users can no longer select the 69 scheduling columns of public.deals directly (column grants). They come from `public.deal_schedule_fields(deal ids)`: a Client-Buyer gets only the buyer columns, a Client-Seller only the seller columns, and neither gets the file's agreed closing (scheduled_*, closing_time, closing manual address) or the other side's settlement agent. Agents, an agent who is also a client, and staff get every column, as before.
- **Client:** deal reads list the readable columns (`js/data/deal-columns.js`) and merge the function's answer; before the database file is applied the function is missing and the columns are read from deals as today.
- **Unchanged:** deals.closing_date stays readable to everyone on the file; the 'Closing confirmed' bell and the joint closing-date request (questions for Matt).
- **Database:** `supabase/migrations/20261215100000_mf156b_deal_schedule_columns.sql` (rollback in supabase/rollbacks). A new deals column must be granted to authenticated and added to DEAL_READ_COLS. Tests: `test/test-mf-156b-schedule-columns-sql.sh`, `test/test-mf-156b-schedule-columns.js`.

## Buyers, sellers and agents see their CLA team: names on documents and contacts on the Overview (MF-153 + MF-160)
- **Status:** Built (PR open, rule 27 review came back CHANGES NEEDED Dec 15; reworked into two reads, waits for re-review; database file not applied). Tracker rows 642 (MF-153) and 649 (MF-160). Matt Landsberg, email of Dec 14 2026 3:58 PM ET (Gmail 1a27659a51e4f60c), confirm-back 1a2766fc5d520705, Matt confirmed Dec 14 5:10 PM ET (Gmail 1a2769b722dc05be): MF-153 "documents, I believe"; MF-160 "buyer/seller/agent. They need to know how to contact their CLA contact."
- **What's built:** on Documents, a buyer, seller or agent sees the name of the CLA staff member who shared a document (for example the processor) instead of "CLA Title & Escrow". The buyer and seller Overview "Your closing team" lists the file's assigned processor and pre-processor (and the CLA transaction coordinator and sales rep) with work email and phone, even when they were not added as contacts. Agents get a "Your closing team at CLA" box on their Overview with the same people.
- **MF-153b fix (Dec 15 browser check, PR open, tracker row MF-153b):** buyers and sellers still saw "CLA Title & Escrow / Shared with you by CLA Title" on documents the processor shared, because the processor is listed as a file party and the client rule hid every other file party. Now CLA staff who are file parties (Processor, Preprocessor, Transaction Coordinator, Sales Person) show by name and role to buyers and sellers. Agents and the other client are still shown as "CLA Title & Escrow" on what CLA shared (unchanged, John Nov 4). No database file. Test: `test/test-doc-senders.js`.
- **How:** two new reads, both only for someone who can already open the file (`private.can_access_deal`) and only inside the viewer's demo scope. `public.file_cla_team(deal)` (Overview and the agent box): the assigned processor, pre-processor, CLA TC and CLA sales people with name, team role, work email and work phone; it never reads documents. `public.file_doc_senders(deal, document ids)` (Documents only): names only, no email or phone, of the CLA staff who uploaded the documents the page shows (at most 200 ids), checked one document per uploader with `private.document_readable`. Outside users are never returned. Email and phone are blank for an inactive or removed login.
- **Unchanged:** a buyer or seller still sees "CLA Title & Escrow" for a document another party (for example the other side's agent) uploaded and CLA shared with them. Staff screens are unchanged.
- **Database:** `supabase/migrations/20261215080000_mf153_file_cla_team.sql` (new function and grants only; no table, policy or data change). Rollback: `supabase/rollbacks/20261215080000_mf153_file_cla_team.sql`. Until it is applied the pages show what they show today.
- **Missing:** apply on TEST after review. Tests: `test/test-mf-153-file-cla-team.js`, `test/test-mf-153-file-cla-team-sql.sh`.

## Task grid: one search box to find a file (MF-158)
- **Status:** Built (PR open). Tracker row 647. Matt Landsberg, email of Dec 14 2026 3:58 PM ET (Gmail 1a27659a51e4f60c), confirm-back 1a2766fc5d520705, Matt confirmed Dec 14 5:10 PM ET (Gmail 1a2769b722dc05be): "one search box assuming the search is flexible enough when you type in "caroline" it knows that is a processor."
- **What's built:** a "Find a file" box above the Task grid. Typing filters the rows to files whose file number, address, processor, pre-processor, transaction coordinator, salesperson, buyer, seller, agent (name or company) or lender matches every word typed, and shows who matched under the file number (for example "Processor: Caroline …"). A count says "3 of 40 file(s)". It works with the Open / On-hold / Closed / All tabs.
- **How:** the names are read once, on the first letter typed, for the files on screen (`getTaskGridSearch`: deals, deal_sales_people, deal_participants with contacts, profiles; Admin and Super admin only, like the grid). Opening the grid makes no new reads. Matching is in `js/data/task-grid-search.js`.
- **Database:** none.
- **Missing:** nothing. Test: `test/test-mf-158-task-grid-search.js`.

## Agents: one tap back to the file Overview, shorter phone header (MF-165)
- **Status:** Built (PR open). Tracker row 654. Matt Landsberg, email of Dec 14 2026 3:58 PM ET (Gmail 1a27659a51e4f60c), confirm-back 1a2766fc5d520705, Matt confirmed Dec 14 5:10 PM ET (Gmail 1a2769b722dc05be): "file overview screen".
- **What's built:** on every file page except the Overview, an agent (any outside user on the standard layout) sees a "‹ File overview" button at the top that opens the file's Overview. On a phone (700px wide or less) the agent's header is shorter: a 60px top bar with a smaller logo, no "Welcome ... to CLA Portal Live Test" line, no breadcrumb (the button replaces it), and no property search box on file pages (Switch order and Open Orders stay). About 130px more of the page shows on an iPhone 13. Buyers and sellers (client layout) and staff are unchanged.
- **Database:** none.
- **Missing:** nothing. Test: `test/test-mf-165-agent-file-home.js`.

## Ask before opening a second file at the same address (MF-161)
- **Status:** Built (PR open). Tracker row 650. Matt Landsberg, email of Dec 14 2026 3:58 PM ET (Gmail 1a27659a51e4f60c), confirm-back 1a2766fc5d520705, Matt confirmed Dec 14 5:10 PM ET (Gmail 1a2769b722dc05be): "yes" (the warning shows the existing file numbers).
- **What's built:** when Place order (or Save as draft, which also opens a file) is pressed and a file already exists at that address (open, on hold or closed; cancelled files are not counted), a box says "A file with this address already exists", lists the file numbers (each opens in a new tab) and asks "Open a new file at this address anyway?". Cancel keeps the order form as it was; "Yes, open a new file" places it. A new address places with no question.
- **How:** reuses the existing address check from the Review step (`findDuplicateOrders`, same match rules); `sameAddressConfirm` in `js/data/order-duplicates.js` builds the message.
- **Database:** none.
- **Missing:** nothing. Test: `test/test-mf-161-same-address-confirm.js`.

## Buyers and sellers: "All your tasks are completed" and back to the Overview (MF-152)
- **Status:** Built (PR open). Tracker row 641. Matt Landsberg, email Dec 14 2026 3:58 PM ET (Gmail 1a27659a51e4f60c): "When all tasks are completed, show that all tasks are completed and take the user back to the Overview Screen"; confirm-back answer Dec 14 5:10 PM ET (Gmail 1a2769b722dc05be): "buyers and sellers".
- **What's built:** when a buyer or seller completes a task (or acknowledges an agreement) and nothing is left for them, they see "All your tasks are completed. Thank you! We will let you know if anything else is needed." and land on their Overview, which shows the same message at the top. If something is left, it works as before (next task opens, MF-144).
- **Unchanged:** agents and CLA staff.
- **Database:** none.
- **Missing:** nothing known. Test: `test/test-mf-152-all-tasks-done-overview.js`.
- **MF-152-FLAKE, the all-tasks-done redirect sometimes went to the task list (found Dec 17 2026 on main's e2e walkthrough, run 49978771230 attempt 1 buyer and attempt 4 seller). Fix in review, PR open.** Sometimes, after a buyer or seller completed their last task, the portal said "Task complete. Thank you!" and went back to the task list instead of saying all tasks are completed and opening the Overview. Cause: the file header read for a task page can start while the page's sign-in check is still running, and it only attached the person's role on the file when that check had already finished. When it had not, the header had no role (the top bar read "null on this file"), and it is kept for 30 seconds, so the task page did not know the person was a buyer or seller and skipped the all-done step. The header now waits for the same profile read the sign-in check uses, so the role is always attached. Buyers, sellers and agents on a task page are fixed; CLA staff and TCs are unchanged. No database change. Cache stamp 202612170930. Test: `test/test-mf-152-flake-shell-role.js`. The e2e test was not changed.

## Buyers and sellers no longer see their own Email on Personal information (MF-151)
- **Status:** Built (PR open). Tracker row 640. Matt Landsberg, email Dec 14 2026 3:58 PM ET (Gmail 1a27659a51e4f60c): "Remove the email field in Personal Information for buyers and sellers, as their email is how they access the portal." Confirm-back answer Dec 14 5:10 PM ET (Gmail 1a2769b722dc05be): "keep the spouses email, as it may be needed."
- **What's built:** a buyer or seller filling their own Personal information has no Email question. The form sends their sign-in email (or the email already saved on that copy) in a hidden field, because every published version of the task still requires Email and the database checks it.
- **Unchanged:** the spouse email in the spouse section, the POA agent email and the entity representative email. CLA staff opening a buyer's or seller's Personal information still see Email.
- **Database:** none.
- **Missing:** the template itself still lists Email; a later template version could drop it. Test: `test/test-mf-151-no-own-email-personal-info.js`.

## Mac screenshots (.png) upload for every role (MF-149)
- **Status:** Built (PR open). Tracker row 638. Matt Landsberg, email Dec 14 2026 3:58 PM ET (Gmail 1a27659a51e4f60c): "allow for .png files to be uploaded to documents"; confirm-back answer Dec 14 5:10 PM ET (Gmail 1a2769b722dc05be): "all parties".
- **Cause:** .png was already allowed. A Mac screenshot is named "Screenshot 2026-12-14 at 2.15.18 PM.png" with a special narrow space before PM. Hosted storage refuses a file key with that character, so the upload failed (TEST log Dec 14 2:16 PM ET: four refused tries on that name).
- **What's built:** the stored file key is a safe copy of the name (special spaces become normal spaces, other unusual characters become _). The name people see is unchanged. Covers Documents uploads, message and email attachments, task uploads, the document library and CRM note files, for every role.
- **Database:** none. Old files keep their keys.
- **Missing:** nothing known. Test: `test/test-mf-149-png-upload-storage-key.js`.
- **e2e-roles-test:** `tests/e2e-roles/specs/mf-149-png-upload.spec.js` uploads a Mac-named .png as seller, buyer and listing agent with the real role logins on TEST (added Dec 15 2026; test-only, no existing test changed).

## Agents no longer see the Agent fees box; they use the Commission information task (MF-131)
- **Status:** Built (PR open). Tracker row 593. Matt Landsberg, email Dec 6 2026 11:27 AM ET (Gmail 1a24c2ea923a7ccb), answered in his email of Dec 14 3:58 PM ET (Gmail 1a27659a51e4f60c) and confirm-back reply Dec 14 5:10 PM ET (Gmail 1a2769b722dc05be): "remove agent fees box."
- **What's built:** Buyer's agents, listing agents and an agent's TC no longer get the Agent fees box under their task section on Tasks. They type their commission on the Commission information task (MF-127), which still saves it as that side's Agent fee. The task text an agent reads no longer points to the box. A commission CLA Title entered with a split, base or additional amount shows read-only to the agent with "Entered by CLA Title. To change it, message your processor."
- **Unchanged:** CLA staff (Processor, Sales Processor, Sales Person, Sales Team, admins) and the CLA Transaction Coordinator keep the Agent fees box, including admin and other fees. Buyers and sellers never saw it.
- **Database:** none. The hosted task template text is reworded on screen for agents only.
- **Missing:** an agent can no longer see or confirm the admin fee or other fees CLA Title entered (they were only in the box). Test: `test/test-mf-131-agent-fees-box-staff-only.js`.

## Reply to a processor email for buyers, sellers and agents (MF-154)
- **Status:** Built (PR open). Tracker row 643. Matt Landsberg, email of Dec 14 2026 3:58 PM ET (Gmail 1a27659a51e4f60c), confirm-back 1a2766fc5d520705, confirmed Dec 14 5:10 PM ET (Gmail 1a2769b722dc05be).
- **What's built:** on an email from the processor in Messages, a buyer, seller or agent now has a Reply button (on each email and under the thread), on a phone and a computer. Reply opens a short form addressed to the person who wrote (or the file's Processor, or the CLA Title file inbox when no Processor is assigned), with "Re: <subject>". Send starts a portal conversation; nothing is emailed. They can still answer from their own email as before.
- **Unchanged:** CLA staff with connected Gmail keep the Gmail Reply; staff without Gmail see the same note as before.
- **Database:** none.
- **Missing:** the portal reply is its own conversation in Messages; it is not added to the Gmail thread. Test: `test/test-mf-154-email-reply-for-parties.js`.

## Task list shows a just-completed task as done right away (MF-150)
- **Status:** Built (PR open). Tracker row 639. Matt Landsberg, email of Dec 14 2026 3:58 PM ET (Gmail 1a27659a51e4f60c), confirm-back 1a2766fc5d520705, Matt confirmed Dec 14 5:10 PM ET (Gmail 1a2769b722dc05be).
- **What's built:** after a buyer, seller or agent completes a task, the next task or the task list now shows it as done straight away. Before, on a hosted login, the list could keep showing it as due or overdue for up to 30 seconds (until the task was opened again), because the list read for the task page's tab badges was handed on after the save.
- **How:** any save now drops the reads shared inside the current page visit (`navigationReads().drop()` in `js/data/read-batch.js`, called from the adapter's write wrapper). Reads with no save in between are still shared, so no extra page calls.
- **Database:** none.
- **Missing:** nothing. Test: `test/test-mf-150-task-list-after-complete.js`.

## Files attached to a portal message open again (MF-164)
- **Status:** Built (PR open). Tracker row 653. Matt Landsberg, email of Dec 14 2026 3:58 PM ET (Gmail 1a27659a51e4f60c), confirm-back 1a2766fc5d520705, confirmed Dec 14 5:10 PM ET (Gmail 1a2769b722dc05be). Related MF-067 (emailed documents, still on hold).
- **What's built:** a file attached to a portal message (new message or reply, any role) is stored as the real file, so it opens from Documents for staff and everyone it is shared with. An empty file (0 bytes, for example a phone photo still in iCloud) is refused with a plain message instead of being saved.
- **Cause:** the message sender handed each attachment over twice (as a data URL and as `file:` holding the same plain object); the uploader used the plain object, so storage kept the 15 characters "[object Object]". The listing agent's photo on MD-26-97677 (Dec 14) and four earlier TEST files since Nov 9 have that 15-byte body. Their bytes are lost; they have to be attached again.
- **Database:** none.
- **Missing:** a file attached in a message is listed in Documents and named in the message text ("Files on this order: …"), but the message itself still has no clickable attachment. Test: `test/test-mf-164-message-attachment-bytes.js`.

## Remove the duplicate Prorations link from CLA tools (FF-122)
- **Status:** Built (PR open). Francis Santos, "CLA tools- Remove Duplicate" (Gmail 1a275e59604a1712, Dec 14 2026 1:51 PM ET).
- **What's built:** the file sidebar's CLA tools section no longer lists Prorations. Processors, Preprocessors and admins still open Taxes & Prorations under General. The Prorations page itself (`?v=prorations`) and all proration calculation and data are unchanged.
- **Note:** Sales Person, Sales Team and Transaction Coordinator cannot open Taxes & Prorations, so for them the CLA tools link was the sidebar path to the read-only Prorations page. They can still reach that page from the note at the bottom of Charges > K/M and L/N Debits/Credits, from the ledger's fee form link, and by its address.
- **Database:** none.
- **Follow-up FF-122b:** Francis retested Dec 14 2026 4:17 PM ET (Gmail 1a2766b2fc4653ef): "Please keep read-only access to Prorations under CLA Tools for the Sales Person role only." CLA tools > Prorations is back for the Sales Person role only (without Admin access). The page stays read-only for them: they are not Accounting editors, so the add form and Edit / Retire buttons are not shown, and the database refuses their writes. Sales Team, Transaction Coordinator, processors and admins do not see the link. No proration logic or data change.
- **Missing:** Francis retests on TEST.

## Commission: "Send to the same recipient as before" (MF-146)
- **Status:** Built (PR open). Tracker row 632. Matt Landsberg, "Portal Feedback Dec 11" (Gmail 1a2666605af4483d, Dec 11 2026 1:37 PM ET), Agent User item 8; John approved building Dec 12 2026 without a confirm-back.
- **What's built:** on Commission information, under "How should we send your commission?", a buyer agent or listing agent who finished a Commission information task before sees the checkbox "Send to the same recipient as before" with one line saying what it was (for example "FedEx overnight check to 1 Fake St, Rockville, MD 20850" or "Wire to First Bank, account ending 6789"). Ticking it fills the method and its details; unticking clears them; changing the method or a detail unticks it. Works for FedEx overnight (check), Wire and At settlement. MF-130's saved wire default question is unchanged.
- **Database:** `supabase/migrations/20261212160000_mf146_same_recipient.sql` adds `public.get_my_last_commission_payout(uuid)` (own completed tasks only, only the 10 payout answers, numbers masked during View as). Rollback drops it.
- **Missing:** nothing. Tests: `test/test-mf-146-same-recipient.js`, `test/test-mf-146-same-recipient-sql.sh` (scratch Postgres).

## Agents no longer get "Confirm Home Warranty Information" (MF-147)
- **Status:** Built (PR open). Tracker row 633. Matt Landsberg, "Portal Feedback Dec 11" (Gmail 1a2666605af4483d, Dec 11 2026 1:37 PM ET), Agent User item 9; John approved building Dec 12 2026 without a confirm-back.
- **What's built:** new files no longer create the agent task "Confirm Home Warranty Information" (database list `private.agent_task_defs()` and the demo list). Open copies on existing files are cancelled (7 on TEST); a copy an agent already finished still opens and reads. The buyer/seller home warranty task is unchanged.
- **Database:** `supabase/migrations/20261212151000_mf147_retire_agent_home_warranty.sql` (rollback in `supabase/rollbacks/`, reopens only the TEST ids it cancelled). Applies after MF-145's file.
- **Missing:** nothing. Test: `test/test-mf-147-retire-agent-home-warranty.js`.

## Agents no longer get "Confirm Your Transaction Information" (MF-145)
- **Status:** Built (PR open). Tracker row 631. Matt Landsberg, "Portal Feedback Dec 11" (Gmail 1a2666605af4483d, Dec 11 2026 1:37 PM ET), Agent User item 7; John approved building Dec 12 2026 without a confirm-back.
- **What's built:** new files no longer create the agent task "Confirm Your Transaction Information" (database list `private.agent_task_defs()` and the demo list). Open copies on existing files are cancelled (7 on TEST); a copy an agent already finished still opens and reads. The task no longer shows in the task on/off switches. Agent home warranty (MF-147) and the buyer/seller home warranty are unchanged.
- **Database:** `supabase/migrations/20261212150000_mf145_retire_agent_transaction_info.sql` (rollback in `supabase/rollbacks/`, reopens only the 7 TEST ids it cancelled).
- **Missing:** nothing. Tests: `test/test-mf-145-retire-transaction-info.js`, `test/test-mf-145-retire-transaction-info-sql.sh` (scratch Postgres).

## After completing a task, the next open task opens (MF-144)
- **Status:** Built (PR open). Tracker row 630. Matt Landsberg, "Portal Feedback Dec 11" (Gmail 1a2666605af4483d, Dec 11 2026 1:37 PM ET), Agent User item 6; John approved building Dec 12 2026 without a confirm-back.
- **What's built:** pressing Submit / Complete on a task page (agent tasks such as Confirm client contact information, and intake tasks such as Commission information) now opens that person's next open task on the same file (earliest due date first), with "Task complete. Here is your next task." When nothing is left, it behaves as before (agent tasks show the Task Complete page; intake tasks go to My Tasks).
- **Missing:** nothing. Save progress is unchanged. Staff editing a task inline on the Tasks list is unchanged. Test: `test/test-mf-144-next-task.js`.

## Confirm client contact information: Already provided (MF-143)
- **Status:** Built (PR open). Tracker row 629. Matt Landsberg, "Portal Feedback Dec 11" (Gmail 1a2666605af4483d, Dec 11 2026 1:37 PM ET), Agent User item 5: "At the top of the confirm client contact info. Have a checkbox stating already provided and complete the task." John approved building Dec 12 2026 without a confirm-back.
- **What's built:** an **Already provided** checkbox at the top of the agent's Confirm Client Contact Information task. Ticking it hides the client questions; Submit completes the task. View Submission shows "Client contact information: Already provided". Modify lets the agent untick it and answer normally.
- **Database:** `supabase/migrations/20261212140000_mf143_agent_contacts_already_provided.sql` (rollback in `supabase/rollbacks/`) adds one early return to `private.agent_validate` for this task only.
- **Missing:** nothing. Tests: `test/test-mf-143-already-provided.js`, `test/test-mf-143-already-provided-sql.sh`.

## Married: spouse Email left, Phone right (MF-142)
- **Status:** Built (PR open). Tracker row 628. Matt Landsberg, "Portal Feedback Dec 11" (Gmail 1a2666605af4483d, Dec 11 2026 1:37 PM ET), Agent User item 4; John approved building Dec 12 2026 without a confirm-back.
- **What's built:** on Confirm client contact information (Added client contact 1, 2 ... and the represented clients), choosing Married shows the spouse's Email on the left and Phone on the right, the same order as the client row. On a phone the fields stack Email, then Phone.
- **Missing:** nothing. Test: `test/test-mf-142-married-email-left.js`.

## Read-only CRM access wins over ownership

**How it should work.** A Processor or Preprocessor who can open the CRM can look at records. They cannot edit, save, delete, or complete a record even when they are the owner. A Sales Person can still change a record they own. An Admin and a Super admin can still change any record. Place Order can still add a company that has no owner.

**Status: In progress.** Janine Santos, Dec 9 2026, 7:02 PM ET: "If a Processor or Preprocessor has read-only access, they should not be able to edit the record even if they are made the owner. The read-only restriction should take precedence." Pull request: [PR 604](https://github.com/Johncoester/cla-portal-demo/pull/604). Not Live until the database file is applied on TEST.

**What's built**

- Edit, Archive, Close, and Convert stay off for a Processor or Preprocessor, including on a record they own.
- Saving a lead, client, company, opportunity, note, or task they own is refused with "You have read-only access to the CRM."
- Spec: [docs/specs/crm-readonly-wins.md](docs/specs/crm-readonly-wins.md).

**What's still missing**

- Apply `supabase/migrations/20261210040000_crm_readonly_wins.sql` on TEST. Do not mark Live before that.

**Links**

- Spec: [docs/specs/crm-readonly-wins.md](docs/specs/crm-readonly-wins.md)
- Pull request: [PR 604](https://github.com/Johncoester/cla-portal-demo/pull/604)
- Source: Janine Santos, Dec 9 2026, 7:02 PM ET.

**Decisions**

- `private.crm_row_guard()` is not replaced. Pull request 599 still sees md5 `bf376cb3c0c3a7dba142aa9539ad774b` until that pull request applies its own patch.
- Cache stamp 202612091250, above main's 202612091240.

---

## CLA e-sign: buyers and sellers sign in the portal (ESIGN-1)

**How it should work.** The processor sends a PDF for signature from Documents, or the buyer's or seller's ALTA settlement statement straight from the ALTA tab. Each signer gets a Sign task. They open the document, accept the e-sign consent once per file, type or draw their signature, enter a 6-digit code emailed to them, adopt the signature and sign. A signer who finds a mistake tells CLA Title instead of signing. Staff see who signed and when, open the full signing record (the certificate), and save the signed copy (the document plus its certificate) to Documents. No outside e-sign service is used.

**Status: In progress.** Asked by John Coester, Dec 8-9 2026 ("Create a esigning platform"; buyers and sellers sign the ALTA). Built by Claude. Pull request: [PR 603](https://github.com/Johncoester/cla-portal-demo/pull/603). Not Live until `supabase/migrations/20261209190000_esign_cla.sql` is applied on TEST and someone signs a test ALTA there.

**What's built**

- Send for signature on Documents (PDFs only; wire instructions never) and on the ALTA tab's Buyer / Borrower and Seller views. The ALTA button saves the statement as a PDF that only that side and CLA staff can see.
- A buyer's ALTA on a financed file needs the processor to tick "The lender's closing instructions allow the buyer to e-sign the ALTA".
- The request keeps the PDF's SHA-256 fingerprint. An ALTA request also keeps the figures it was sent with; the ALTA view warns when they changed afterwards.
- The signer's page: consent, typed (three styles) or drawn signature, emailed 6-digit code (15 minutes, 5 tries, a new code after a minute, 6 codes at most), "I adopt", Sign; or "tell CLA Title what is wrong". Works on a phone.
- Only the signer can sign: not an agent for a client, not CLA staff, not "View as".
- A permanent signing record (`signature_events`) that cannot be changed or deleted, with IP address and device for each step. The certificate shows it on screen and as a PDF.
- After the rule 27 review (Grok, Dec 9): what proves a signature (email, picture, code hash, IP, device) is in a table nobody can read directly; parallel wrong codes cannot get past 5 tries; the code is blanked from the outbox once sent; a signer's certificate hides co-signers' details. Database file renamed to `20261209190000` (PR 599 used the old number).
- Save signed copy: the certificate PDF is saved next to the document with the same "Who can see it" and linked to the request.
- Dec 10 2026 fix: John's first test on TEST (MD-26-97260, buyer's ALTA) was refused by the old provider check on `signature_requests`. `20261210150000_esign_provider_cla.sql` adds 'cla' to it; the e-sign SQL test now has TEST's constraints, so the checks catch this.
- The Oct 31 demo e-sign is replaced on demo data and on the live site.
- **ESIGN-2, "please sign" email (John, verbal on a call, Dec 10 2026 about 1:05 PM ET; tracker row ESIGN-2). In progress, review only, not applied on TEST.** Send for signature now also emails each signer (buyer, seller, buyer agent, listing agent): the file number, the property, the document name and a link straight to their Sign task. One email per signer per request; never the document, a code or wire details; skipped if the request is cancelled, declined or signed before it goes out. It is sent as CLA Title Portal <testportal@clatitle.com> through that mailbox's Gmail connection, not the processor's Gmail (falls back to the processor's Gmail if that mailbox is not connected). Database file `supabase/migrations/20261210160000_esign_request_email.sql`, rollback `supabase/rollbacks/20261210160000_esign_request_email.sql`. The `outbox-send` edge function must be redeployed for the portal mailbox to send it. Pull request: see the tracker row. No site files change, so the cache stamp stays 202612091250. Tests: `test/test-esign-sql.sh`, `test/test-esign-email.js`. Spec: "The please-sign email" in [docs/specs/esign.md](docs/specs/esign.md).

**What's still missing**

- Apply the database file on TEST (rule 4). Until then the live site's Send for signature returns an error.
- ID check (driver's license + selfie, Stripe Identity, $1.50 each). Needs John's Stripe account. Planned as ESIGN-3 (ESIGN-2 is the "please sign" email below).
- Signatures are not stamped onto the document's own pages; the certificate PDF is saved beside the unchanged document.
- The code email goes out from the file's processor's Gmail, like every portal email. If that Gmail is not connected, the code is not sent (the Reminder Outbox page says why). The ESIGN-2 "please sign" email uses the portal mailbox instead.
- **ESIGN-2 follow-up, the email link opens the Sign task after sign-in (John Coester, Dec 10 2026, 3:36 PM ET: the test buyer got the email, but clicking the link and signing in did not take them to the signing).** When a signed-out person opens a file link, the portal saves it and sends them to Sign in, then goes back to it after sign-in. The check on that saved link only allowed a file or a file tab (`#/deals/<file>` or `#/deals/<file>/<tab>`), not one task (`#/deals/<file>/tasks/<task>`), so the link was thrown away and a buyer landed on Open Orders. The check now also keeps one task page (and a tab link with a query). The email itself is unchanged, so the email already sent today works once this is on TEST. No database change. Cache stamp 202612101700. Tests: `test/test-mf-126-open-tasks-banner.js`.
- **ESIGN-ROOM part 1 of 3, signing like DocuSign (John Coester, Dec 10 2026, 4:33–4:54 PM ET: "the signing should act just like docusign or any other signing system", "the link will take them where to sign").** The please-sign email link (`https://testportal.clatitle.com/#/sign/<link>`) opens the signing page straight away: no sign-in and no 6-digit code. A signer who opens their Sign task in the portal goes to the same page. The page shows the document itself with yellow Sign here / Initial here / Date tags, Start and Next, one Adopt Your Signature window (name filled in; pick a style or draw), tap a tag to stamp it, Finish when every tag is done, and Decline. Works on phones. Each signer's link is long and random; only its fingerprint is stored; it lasts 30 days and stops working when the request is signed, declined or cancelled. The signed-out page only reaches the database through the `esign-room` edge function (no table access), the document comes as a 60-second download link, and tries are limited per address and per link. Until part 2 lands, every request gets a signature box and a date box at the end of the last page. Part 2: staff drag boxes onto pages. Part 3: signatures stamped into the PDF, certificate page, processor told, signers emailed the finished copy. Database file `supabase/migrations/20261210220000_esign_room.sql`, rollback `supabase/rollbacks/20261210220000_esign_room.sql`; edge function `supabase/functions/esign-room` (deploy with `--no-verify-jwt`). Tests: `test/test-esign-room.js`, `test/test-esign-room-sql.sh`. Spec: "Signing page (ESIGN-ROOM)" in [docs/specs/esign.md](docs/specs/esign.md).
- **ESIGN-ROOM part 2 of 3, staff place the fields (John Coester, Dec 10 2026: "the signing should act just like docusign").** Send for signature now has a place-fields step like DocuSign's: after picking who signs, staff see the PDF's pages and drag **Sign here**, **Initial here**, **Date signed** and **Text** boxes onto any page for each signer (on a phone: tap a field, then tap the page). Each signer has their own color. Boxes can be moved, resized, made optional (initials and text) and removed; a Text box can carry a label the signer sees (for example "Buyer phone number"). Every signer needs at least one Sign here box; with no boxes placed, each signer gets a Sign here and a Date box at the end of the last page, as before. The signer sees only their own boxes as yellow tags; a Text tag asks for the words (up to 100 characters). The request and its boxes are saved in one call. Database file `supabase/migrations/20261211030000_esign_room_fields.sql`, rollback `supabase/rollbacks/20261211030000_esign_room_fields.sql`; the `esign-room` edge function is redeployed (Text box words up to 100 characters). Tests: `test/test-esign-room-fields.js`, `test/test-esign-room-fields-sql.sh`.
- **ESIGN-BACK, Go to my portal after signing (John Coester, test video Dec 10 2026 7:04 PM ET).** The "You're done signing" screen has a Go to my portal button that opens the signer's order (#/deals/<id>); signed out, they sign in and land back on that order (PR 612's saved link). Also on the already signed, declined, cancelled and expired screens. Database file `20261211010000_esign_back.sql` adds the order id to the signing page's answer for real links only (rollback included). Tests: `test/test-esign-back.js`, `test/test-esign-back-sql.sh`.
- **ESIGN-LIST, your documents on this order (John Coester, test video Dec 10 2026 7:04 PM ET).** The signing page lists the signer's own signature requests on the same order (Open now / Needs signing / Signed) in a left panel (a fold-out list on phones), and a click opens the next one without signing in; the server checks it is the same signer, same order and still open, and hands back a 2-hour link for it. The finish screen offers "Sign the next document". Database file `20261211020000_esign_list.sql` (rollback included), esign-room edge function `hop` action (redeploy). Tests: `test/test-esign-list.js`, `test/test-esign-list-sql.sh`.
- **ESIGN-DONE, completed PDF, Certificate of Completion and Completed emails (John Coester, Dec 10 2026: "it must work just like DocuSign"; part 3 of 3).** When every signer has finished, the esign-room edge function draws the signatures, initials, dates and text into their boxes, adds a Certificate of Completion page (request id, document, each signer's name, email, role, sent / viewed / signed times in ET, IP, consent), saves it on the order as "<name> - Completed.pdf" (type Completed), shows it on the last signer's done screen with a Download button, lists it as Completed in the signer's left list and in staff Signatures, and emails every signer and the sender "Completed: <document> for <file#>" from testportal@clatitle.com with their own no-login link (`#/signed/<token>`, 30 days). Database file `20261211040000_esign_done.sql` (rollback included); redeploy esign-room and outbox-send. Tests: `test/test-esign-done.js`, `test/test-esign-done-sql.sh`.
- **FF-123, Send for signature: pick who signs from the Order Contacts, outside recipients, signing order (Francis Santos, emails "Send for signature functionality" Mon Dec 14 2026 3:08 PM ET and her confirmation 3:42 PM ET; tracker row 637; PR link added after it opens).** Placing a Sign here / Initial here / Date / Text box opens a popup (tabs Signature / Initials / Date / Text, "Add Signature Line for", Order Contacts with a role tag each, "Search contacts...", "+ Add Recipient", Add / Cancel). The list is the order's people: buyers or borrowers, sellers, spouses (from the contact's spouse details), buyer and listing agents, lenders and anyone else on the order, with or without a portal login. A document can have up to 20 recipients. "+ Add Recipient" takes a name and email; "Save to Order Contacts" also adds them to the order's contacts (as Other), otherwise they are used for that document only. Everyone gets their own secure signing link and nobody needs a portal account; people with a login still get their Sign task as before, people without one get no task. By default everyone signs at once; "Set signing order" (numbers with up / down) emails one signer after another, and someone who opens their link early is told who they are waiting for. The completed copy with the Certificate of Completion still saves to Documents and every signer, outside ones included, gets the Completed email. Kept: only the processor (manager) can send, View as cannot, wire instructions are never sent, an ALTA only goes to its side, a login signer must be able to see the document, links are stripped from the outbox copies. Database file `supabase/migrations/20261214180000_ff123_esign_recipients.sql` (rollback `supabase/rollbacks/20261214180000_ff123_esign_recipients.sql`); the esign-room edge function is unchanged. Tests: `test/test-ff123-esign-recipients.js`, `test/test-ff123-esign-recipients-sql.sh`. Spec: "Order Contacts, outside recipients and signing order (FF-123)" in [docs/specs/esign.md](docs/specs/esign.md).
- ESIGN-2: the "please sign" email is plain text with the link on its own line (no styled button), and a TC-only agent's copy goes to their TC under the existing TC-only rule.
- Before go-live: CLA's underwriter or counsel reviews the certificate, knowing that the document fingerprint is worked out by the staff member's browser when it is sent. Ask the main lenders whether they accept an e-signed buyer ALTA.

**Links**

- Spec: [docs/specs/esign.md](docs/specs/esign.md)
- Database file: `supabase/migrations/20261209190000_esign_cla.sql`; rollback: `supabase/rollbacks/20261209190000_esign_cla.sql`
- Provider fix: `supabase/migrations/20261210150000_esign_provider_cla.sql`; rollback: `supabase/rollbacks/20261210150000_esign_provider_cla.sql`
- Tests: `test/test-esign.js`, `test/test-esign-sql.sh`, `test/test-esign-email.js`

**Decisions**

- John, Dec 8 2026: build signing in the portal instead of paying for BoldSign, Dropbox Sign or DocuSign. First use: buyers and sellers sign the ALTA.
- The lender's closing instructions decide whether a buyer may e-sign the ALTA; the processor confirms it on each financed file.
- Notarized documents (deeds, deeds of trust) are not signed this way.

---

## Deals email templates

**How it should work.** Clone, the new-template form, and the template list offer Deals, the portal's orders, as well as Leads, Clients, Companies, and Opportunities. A template cloned onto Deals keeps the subject and the email as written. On a Deal, Insert Template fills the fields the Deal page already shows. A Processor still cannot create or change a template.

**Status: In progress.** Asked by Janine Santos, Dec 9 2026, after she retested Clone. The lead approved building it. Pull request: [PR 605](https://github.com/Johncoester/cla-portal-demo/pull/605). Not Live until the database file is applied on TEST and someone checks it there. Do not apply it to production.

**What's built**

- Deals is a template module. Create, the list filter, and Clone include it.
- Merge fields are the Deal page fields: Deal Name, File Number, Property Address, State, Amount, Loan Amount, Stage, Closing Date, Open Date, Deal Owner, Sales Reps, Transaction Type, Lender, Loan Officer, Buyer Agent TC, Listing Agent TC, and Processor.
- Janine's Dec 10 retest, pull request [PR 613](https://github.com/Johncoester/cla-portal-demo/pull/613): a Deal template also offers the order's people. Buyers, sellers, buyer agents, listing agents, and lenders each have a name, an email, and a phone. Loan officer, transaction coordinator, buyer agent TC, listing agent TC, and processor email and phone are included too. Insert Template reads those from the deal's contacts in the one read the deal already makes. Save, Save as Draft, Save As, and Clone leave the editor and return to the template list with that template shown. After a clone, the browser tab title is no longer the original template's name. No database file. Cache stamp 202612091270.
- Insert Template on a Deal uses Deals templates and fills those fields.
- Migration `supabase/migrations/20261210130000_crm_email_template_deal.sql` adds `deal` to the module check. The template policies do not mention module, so they are unchanged. Rollback `supabase/rollbacks/20261210130000_crm_email_template_deal.sql` refuses while a Deals template exists.
- Spec: [docs/specs/jn-crm-templates-1.md](docs/specs/jn-crm-templates-1.md).

**What's still missing**

- The database file applied on TEST, and a check there. Not Live until that.

**Links**

- Spec: [docs/specs/jn-crm-templates-1.md](docs/specs/jn-crm-templates-1.md)
- Pull request: [PR 605](https://github.com/Johncoester/cla-portal-demo/pull/605)

**Decisions**

- Branched from main, not from the template-fixes pull request. Clone on main already uses the shared module list.
- Cache stamp 202612091240. Main's e-sign stamp is 202612091200. The deal-task pull request is 202612091220. 202612091250 is left for the read-only pull request.
- No change to who can see a template.

---

## Clone a CRM email template (JN-CRM-TEMPLATES-1)

**How it should work.** On a CRM email template, Clone asks for a new name and a module (Leads, Clients, Companies, or Opportunities). Saving creates a new template with that name and module, copies the subject and the email as written, keeps the folder when it still fits, and opens the copy. The copy belongs to the person who cloned it. The original template is unchanged. A Processor does not see Clone and cannot clone.

**Status: In progress.** Asked by Janine Santos. Tracker JN-CRM-TEMPLATES-1. Clone is merged: [PR 601](https://github.com/Johncoester/cla-portal-demo/pull/601). Follow-up: [PR 602](https://github.com/Johncoester/cla-portal-demo/pull/602) (one Save, the attachment message, Detach before the first save, the Clone warning, and a partial file copy). Not Live until someone checks it on TEST. No database file.

**What's built**

- Clone on the template view. The window asks for Name and Module. A blank name stays on the window and says what to fill in.
- The copy can stay on the same module or move to another one. Merge fields are not renamed.
- The demo copy and the hosted copy both keep attached files. A detached file is left off. The hosted copy points at the same stored file. No new file is uploaded and no storage rule is added.
- A Processor is refused. A Super admin and a Sales person each own the copy they make.
- Save creates one template. A second click while that save is running does not create another. The buttons stay disabled until it finishes.
- The attachment message shows only when a file is added or saved. Detach removes a file that has not been uploaded yet.
- Clone asks "Close without saving?" when there are unsaved edits. No leaves the editor. Yes continues.
- If a hosted clone cannot copy every file, it says which files are missing and opens the copy. The copy is not deleted. The database refuses that delete.
- Spec: [docs/specs/jn-crm-templates-1.md](docs/specs/jn-crm-templates-1.md).

**What's still missing**

- A check on TEST by Janine. Not Live until that.
- Opportunities can still be cloned onto Leads. Deals templates are a separate change, below.

**Links**

- Spec: [docs/specs/jn-crm-templates-1.md](docs/specs/jn-crm-templates-1.md)
- Pull request: [PR 601](https://github.com/Johncoester/cla-portal-demo/pull/601) (merged). Follow-up: [PR 602](https://github.com/Johncoester/cla-portal-demo/pull/602)

**Decisions**

- No SQL and no change to who can see a template. Clone uses the same save that Save As already uses, and adds the module plus the file rows. PR 601 used cache stamp 202612080860. This follow-up uses 202612091210, above main's e-sign stamp 202612091200. Place Order stays at 202612080850 (PR 600).
- A half-copied file list is not rolled back. Deleting the new template would need a database change, and the database refuses that delete. The person is told which files did not copy.
- Folders are not tied to a module. The copy keeps the folder when the person may save there (a shared folder, or their own).
- Detach and retire do not remove the stored file. A clone can point at the same stored file as the original. A later cleanup must leave the file when another attachment row still uses that path.

---

## Place Order contact list speed

**How it should work.** On Place Order, the list of people already saved (buyers, sellers, agents, lenders, and their companies) should open with the rest of the page, not after a long wait. A Super admin, a Processor, and an outside agent still see the same people, the same email and phone, and the same hidden-contact flag as they do today. Nobody gains a person they could not see before.

**Status: In progress.** Asked Dec 8 2026. The contact list on Place Order was the slowest read on that page (about 2 seconds for a Super admin on TEST). No tracker row was named. Pull request: [PR 585](https://github.com/Johncoester/cla-portal-demo/pull/585). Not Live until the database file is applied on TEST. Do not apply it to production.

**What's built**

- The contact list reads who is signed in once, then reads the people in one pass. It no longer looks up the caller's role again for every person.
- The list still returns the same columns Place Order uses: name, company, email, phone, whether the contact is hidden, and the login link.
- A scratch copy of the database, with about ten times as many contacts as TEST, checks that every role still gets the same rows.
- Spec: [docs/specs/contact-directory-fast.md](docs/specs/contact-directory-fast.md).

**What's still missing**

- The database file is not applied on TEST. Not Live until that, and until someone opens Place Order there.
- A direct read of the contacts table (not the list Place Order uses) still checks visibility one person at a time. Place Order does not use that read.

**Links**

- Spec: [docs/specs/contact-directory-fast.md](docs/specs/contact-directory-fast.md)
- Pull request: [PR 585](https://github.com/Johncoester/cla-portal-demo/pull/585)

**Decisions**

- The list keeps the same people and the same email and phone rules. It does not add a column, drop a column, or open the list to a role that could not see it.
- Test data in the scratch database is fake. Production is not touched.

---

## CRM Clients list speed (fix A)

**How it should work.** The Clients list should not wait for every company, or for the views bar, after the clients are already in. The company picker loads when Create or Edit opens, and it is not blank. Last Activity Time still comes from the same activity rows, with more of those reads at once. Leads, Companies, and Deals look the same.

**Status: In progress.** Asked Dec 7 2026 from a TEST edge log. No tracker row was named. Pull request: [PR 555](https://github.com/Johncoester/cla-portal-demo/pull/555). No database file. Not Live until someone opens Clients on TEST.

**What's built**

- The Clients list starts the views bar with the contact list.
- Create and Edit load the company list when the form opens, after a Loading… line, so the picker is filled.
- Activity reads run 12 at a time instead of 6. The chunks stay at 150 ids. The row order and the newest stamp stay the same.
- Spec: [docs/specs/crm-clients-list-speed.md](docs/specs/crm-clients-list-speed.md).

**What's still missing**

- A signed-in check on TEST. Not Live until that check passes.
- A list of about 110,000 clients is unchanged. Paging that read is fix D.

**Links**

- Spec: [docs/specs/crm-clients-list-speed.md](docs/specs/crm-clients-list-speed.md)
- Pull request: [PR 555](https://github.com/Johncoester/cla-portal-demo/pull/555)

**Decisions**

- No SQL and no permission change. Cache stamp 202612080000 on the CRM page, the CRM reader, the adapter chain, and the shell. Stylesheet pins stay as they are on main. PR 550 is on main at cache stamp 202612072300. Main's shell is 202612072400. This change stays at 202612080000, which is still above both. The lead reserved 202612072330 through 202612072359.
- Estimated harness, not the TEST clock: 100 ms CORS preflight plus 100 ms per request, 3,600 fake clients (24 activity chunks, the size that matches the log's about 0.8 seconds of activity) and 180 fake deals. The Clients list data, after the shared owner and settings read, went from 8 serial hops to 3. With that shared read included, the harness measured 9 hops and 1,818 ms before, and 4 hops and 812 ms after. Deals stayed at 2 hops and 403 ms. The TEST log was 1.95 seconds, 8 hops, and 0.26 seconds in the database. This change does not alter the 110,000-client read.

---

## CRM list paint before Last Activity (fix B)

**How it should work.** The Clients and Deals lists show their rows as soon as the list comes back. Last Activity fills in a moment later. Sorting, filtering, a custom view, the column chooser, CSV, and mass update that use Last Activity still match the finished list. The rows do not jump unless the list is sorted by Last Activity.

**Status: In progress.** Asked Dec 7 2026. No tracker row was named. Builds on fix A ([PR 555](https://github.com/Johncoester/cla-portal-demo/pull/555)) and merges after it. Pull request: [PR 557](https://github.com/Johncoester/cla-portal-demo/pull/557). No database file. Not Live until someone opens Clients and Deals on TEST.

**What's built**

- Clients and Deals paint from the list read, then fill Last Activity when the activity read finishes.
- A sort or filter on Last Activity waits until that read finishes, then applies once. Any other sort stays put, and the rows do not reorder when the stamps arrive.
- A view, and any other caller of the full list, still waits for the stamps, so the criteria match the same records.
- Spec: [docs/specs/crm-list-paint-before-activity.md](docs/specs/crm-list-paint-before-activity.md).

**What's still missing**

- A signed-in check on TEST. Not Live until that check passes.
- A list of about 110,000 clients is unchanged. That is fix D.

**Links**

- Spec: [docs/specs/crm-list-paint-before-activity.md](docs/specs/crm-list-paint-before-activity.md)
- Pull request: [PR 557](https://github.com/Johncoester/cla-portal-demo/pull/557)

**Decisions**

- No SQL and no permission change. Cache stamp 202612080400 on the CRM page, the CRM reader, the adapter chain, and the shell. Stylesheet pins stay as they are on main. Main's shell is 202612080200 after pull request 558, so 202612080100 is below it. Open Orders stays at 202612080200. Fix A is 202612080000. GitHub code search on main and the open pull requests did not use 202612080400.
- If someone sorts or filters by Last Activity before the stamps arrive, the list keeps the previous correct rows and says the sort or filter will apply when Last Activity arrives. It does not show a blank-stamp order and then correct it. CSV that includes Last Activity waits for the same stamps. Mass update follows the rows on screen, so an activity filter is not part of it until those stamps are in.
- Harness numbers, not the TEST clock. 100 ms for the CORS preflight plus 100 ms per request, 3,600 fake clients and 180 fake deals, including the shared owner and settings read. Clients before (fix A): rows visible and complete at 828 ms. Clients after: rows visible at 442 ms, complete at 809 ms. Deals before: rows visible and complete at 605 ms. Deals after: rows visible at 427 ms, complete at 610 ms. The rows do not reorder when the stamps fill a name or closing-date sort. Fix A's Deals figure of 403 ms left out that shared read (about 200 ms).

## CRM mass update owners (JN-CRM-MASS-OWNER)

**How it should work.** On Leads, Clients, and Companies, Update a field can set Lead Owner, Client Owner, or Company Owner. The list is the same one as Edit. It is everyone who can open the CRM, and it still includes anyone the previous rule already allowed. A salesperson can still change only a record they own, and can still assign a record only to themselves. A person who cannot open the CRM is refused unless they were already allowed by the tick.

**Status: In progress.** Janine Santos, tracker row 570. The lead approved widening the live owner rule. Database file `supabase/migrations/20261207230000_crm_owner_crm_access.sql` (rollback in `supabase/rollbacks/`). Not applied. Not Live until the lead applies it on TEST and someone checks it.

**What's built**

- Update a field offers Lead Owner, Client Owner, and Company Owner. The choice shows the person's name and role, the same way Edit does. Names are escaped.
- The owner list and the save use one rule: CRM access, or the previous tick or Sales Person rule. Deal Owner is unchanged.
- A local timing at 110,000 leads, as a non-superuser with row security and the owner check on each row, is in the pull request.

**What's still missing**

- Apply the database file on TEST. Do not mark Live before that. Then sign in, open CRM, and set an owner from Update a field on a lead, a client, and a company.

**Links**

- Spec: [docs/specs/jn-crm-mass-owner.md](docs/specs/jn-crm-mass-owner.md)
- Before definitions: [docs/specs/jn-crm-mass-owner-before.sql](docs/specs/jn-crm-mass-owner-before.sql)

**Decisions**

- CRM access is the rule already used to enter the CRM: `private.crm_module_user()` (`private.crm_user()` and `private.role_can('crm')`), and the shell's `canUseCrm`. It is an admin, or a Processor, Preprocessor, Sales Person, or Sales Team whose Role access row for CRM is on. The portal-wide CRM switch is not a property of the person, so it stays on the entry check (`crm_need`) and is not repeated on each candidate.
- The previous owners stay, so this only adds people. A ticked user, and an active Sales Person, remain valid even if Role access later turns CRM off for that role.
- Cache stamp 202612072300, above main's 202612072100 and the open pull requests, so a saved copy of the shell is not reused.

---

## CRM save reload

**How it should work.** After Save on a lead or a company, the page should come back with the same screen, without waiting for each read to finish before it asks for the next one. A salesperson is still not asked for someone else's records. A converted lead, and a person who cannot edit, still do not load every company.

**Status: In progress.** Asked Dec 5 2026 from a trace of TEST. No tracker row was named. Branch `cursor/crm-save-reload-parallel-13b8`. The pull request is not opened yet, because another pull request is open. No database file. Not Live until someone saves a lead and a company on TEST.

**What's built**

- Saving a lead is still one update. The reload then starts the lead, its files, notes, and meetings, its emails, and the lead list for the previous and next arrows together. The company list for Convert waits until the lead is known to be open.
- Saving a company is still one update. The reload then starts the company list, the detail, the files, the notes, the pipeline, and the emails together.
- The screen, the words, and the error messages stay the same. If one of those reads fails, the page still fails the way it did before, and a read that was started early is ignored.
- Spec: [docs/specs/crm-save-reload-speed.md](docs/specs/crm-save-reload-speed.md).

**What's still missing**

- A signed-in check on TEST. Not Live until that check passes.
- The full company list and the full lead list are still read. Dropping either one would change Convert or the arrows. That would need a new database read, which this change does not add.

**Links**

- Spec: [docs/specs/crm-save-reload-speed.md](docs/specs/crm-save-reload-speed.md)
- Pull request: not opened yet

**Decisions**

- No SQL and no permission change. Cache stamp 202612041900 on the CRM page, the CRM reader, and the shell. Main had published 202612041800. Open pull request 544 uses 202612041830.
- With a 60 ms delay on each request, a lead reload went from 9 waves and 544 ms to 3 waves and 182 ms. A company reload went from 6 waves and 363 ms to 1 wave and 60 ms. The same reads run in both cases.

---

## CRM deal open and Deals list speed

**How it should work.** Opening a deal from the Deals list, already signed in, should come up in under a second on TEST. The deal and its disbursement details are read together. The usual Deals list reads its filters, its deals, and its views bar together. The screens look the same.

**Status: In progress.** The lead approved fixes A, B, and D as one change on Dec 4 2026. Pull request: [PR 543](https://github.com/Johncoester/cla-portal-demo/pull/543). No database file. Not Live until someone opens a deal on TEST and the list comes up.

**What's built**

- The deal page starts the disbursement row and its change log with the deal. A failed disbursement read still opens the deal.
- The usual Deals list starts filters, deals (and the order fields), and the views bar together. An address that already picks an owner or a client still waits to learn who can see every deal, so a salesperson is not asked for someone else's deals.
- Spec: [docs/specs/crm-deal-open-speed.md](docs/specs/crm-deal-open-speed.md).

**What's still missing**

- A signed-in check on TEST. Not Live until that check passes.
- The reload after a lead or company save is a separate change. See CRM save reload above. Each save is still one write.
- The disbursement figures are not folded into the one-deal read. That would need a database file.

**Links**

- Spec: [docs/specs/crm-deal-open-speed.md](docs/specs/crm-deal-open-speed.md)
- Pull request: [PR 543](https://github.com/Johncoester/cla-portal-demo/pull/543)

**Decisions**

- No SQL and no permission change. Cache stamp 202612041800 on the deal page, the disbursement reader, and the shell.
- Owner and client filters are not sent until the scope is known. The database refuses a salesperson who asks for another owner's deals.

---

## CRM Deals list database speed (fix C)

**How it should work.** The Deals list should come back with the same deals, in the same order, for every role. The database should read who is signed in once, then build the rows together, instead of checking each deal on its own.

**Status: In progress.** Asked Dec 7 2026. No tracker row was named. A database file. Not applied on TEST. Not Live until the file is applied and someone opens Deals on TEST. This merges after pull requests 550, 555, and 557. It needs the lead's review before merge because it touches who can see a deal.

**What's built**

- The Deals list still shows the same columns and the same deals. A Sales Person still sees only the deals they are on, not every deal. The old list worked the same way. A demo account still does not see a real file.
- The database reads the signed-in person once and builds every row in one pass.
- Spec: [docs/specs/crm-deals-list-fast.md](docs/specs/crm-deals-list-fast.md).

**What's still missing**

- The database file is not applied on TEST. Not Live until that happens and someone checks Deals.
- The list still returns every visible deal at once. A shorter page of deals is a later change.

**Links**

- Spec: [docs/specs/crm-deals-list-fast.md](docs/specs/crm-deals-list-fast.md)
- Pull request: [PR 563](https://github.com/Johncoester/cla-portal-demo/pull/563)

**Decisions**

- No change to the screen. No cache stamp. Clients are unchanged.
- No new table, index, or permission rule. The shared checks used by other screens are unchanged.
- On a local copy at TEST size (270 deals), the list went from about 410 ms to about 18 ms. At 22,000 deals and 110,000 contacts it went from about 16–31 s to about 1.1 s. The JSON was the same.

---

## CRM Clients and Deals lists at real scale (fix D)

**How it should work.** The Clients list and the Deals list should open on one page of rows, the way the page-size control already works, even with about 110,000 clients and 22,000 deals. Search, filters, sort, and a saved view's criteria still apply to every match. Select all matching still updates every match, not only the rows on screen. Export CSV still downloads every filtered row, in batches. The Deals client box searches by name instead of loading every client. Last Activity still fills in after the names are on screen.

**Status: In progress.** Asked Dec 7 2026. No tracker row was named. A database file. Not applied on TEST. Not Live. This merges after pull requests 550, 555, 557, and 563. It depends on 563 (the set-based Deals list). The branch also contains the list-paint work from 557 so the page code merges cleanly after that pull request.

**What's built**

- Clients asks for one page through `crm_contact_page`, with the same page sizes, sort, filters, search, and view criteria. The total is the full match count.
- Deals asks for one page through `crm_deal_page`. Who can see a deal is the same as the set-based list. The row is the same.
- Select all matching on the Clients list still sends the filter, so the update covers every match.
- CSV downloads the filtered clients in batches of 500.
- The Deals client box is a name search of at most 20 people. Order fields load for the rows on the page, after the names are up.
- Leads and Companies still load the way they did. Paging those lists is not in this change.
- Spec: [docs/specs/crm-list-server-page.md](docs/specs/crm-list-server-page.md).

**What's still missing**

- The database file is not applied on TEST. Not Live until that happens and someone opens Clients and Deals on TEST.
- Leads and Companies are still one full read.

**Links**

- Spec: [docs/specs/crm-list-server-page.md](docs/specs/crm-list-server-page.md)
- Pull request: [567](https://github.com/Johncoester/cla-portal-demo/pull/567)
- Depends on [PR 563](https://github.com/Johncoester/cla-portal-demo/pull/563)

**Decisions**

- No new table and no index. A page builds the row text only for the rows on screen, which is what made the full list slow and large. The shared checks and the deal permission rules are unchanged.
- A saved view uses the paged list only when every criterion is a field, an operator, and a field type the page read compares the same way as the list. A text custom field stays on the page. A number, date, list, or checkbox custom field opens the full list. Anything else that is not proven equal opens the full list. A column the page cannot order has no sort arrow, including a number custom field. A blank county or city sorts last. A blank client column (place, phone, title, source, role, status, company, owner, tags, email, and a text custom field) sorts last in both directions. Select all matching on a paged view asks for ids only, in batches of 5,000, and does not read Last Activity. Deal search uses the same words as the deal list, including both transaction coordinators, the lender company, the loan officer, the processor, and the source label. It does not search the raw source code. A percent sign is a percent sign. Client search does not search notes, and custom fields in that search are only active, not encrypted, text, long note, email, phone, or web address. A custom-field filter of none means the field is blank. Last Activity on a deal uses the activity date when there is one.
- A blank client name sorts last, the same as the other blank client columns. The follow-up file is `supabase/migrations/20261208230000_crm_list_blank_name.sql`, with rollback `supabase/rollbacks/20261208230000_crm_list_blank_name.sql`.
- On the paged Clients list, Save filter opens the same name box as Deals and saves a named chip. The button was drawn, and the click was only wired on the full-list path.
- Cache stamp 202612080770. Stylesheet pins stay on main. Fix A is 202612080000. Fix B is 202612080100. Fix C has no stamp. The lead reserved 202612072330 through 202612072359. Pull request 550 is 202612072400.
- Scratch Postgres, signed in, row security on, two runs, after blank client columns sort last. Clients page at about 110,000 contacts: 275 ms then 260 ms (the full list was about 10–14 s). Deals page at about 22,000 deals: 37 ms then 33 ms (the full list after fix C was about 1.1 s). Deal filters: 1 ms then 0 ms, and the client list is empty. Client name search for "Scale" among 110,000 people: 1 ms then 1 ms, 20 names. Order fields for 100 deals: 3 ms then 3 ms (the full read was about 4 s). County and state list: 41 ms then 39 ms. Leads and Companies are still one full read; a local scan of 110,000 rows was about 10 ms before sending the rows to the browser. No index was added.
- Cold-load harness, 100 ms preflight plus 100 ms per request. Clients at a TEST-sized server delay: rows visible about 339 ms, finished about 698 ms. Clients at a 110,000-client server delay (250 ms): rows visible about 464 ms, finished about 955 ms. Both are under a second to the first names.

---

## Seller proceeds: wire "confirm at settlement" line (MF-116)

**How it should work.** On "How you want your proceeds", choosing Wire transfer shows one line under the question: "We will ask you to confirm this at settlement. You may also leave this blank and provide wire information at settlement with the notary." Nothing else about the form changes.

**Status: In progress.** Tracker row MF-116. Matt Landsberg, Dec 4 2026, 1:58 PM ET (Gmail 1a2426c754e20f51, reply to confirm-back 1a23c7e8b18f43a0). Front end only, no database file. Not Live until someone checks it signed in as a seller on TEST.

**What's built**

- `withWireSettlementLine` in `js/data/templates.js` adds a note after the method question for every `seller_proceeds` version, shown only for Wire transfer. The note box drops its empty heading when it has none.
- Matt's 7:16 PM answer (Dec 4 2026, Gmail 1a2438fa9dec22f2): when Wire is chosen, the required address question now asks for the **account holder's address** (same key `bank_address`, still required, Wire only). `withAccountHolderAddress` in `js/data/templates.js`; no database file, saved answers kept.
- Spec: [docs/specs/mf-116-seller-wire-settlement-line.md](docs/specs/mf-116-seller-wire-settlement-line.md)

**What's still missing**

- The line says the seller may leave it blank, but the boxes are still required to Mark complete. Save progress works. Raised with Matt.
- Signed-in check on TEST.

## Seller Outstanding Mortgage Information: two more payoff sections (MF-115)

**How it should work.** When the seller answers Yes to "Are there any other mortgages or HELOCs on the property?", two more payoff sections appear (Lender, Current servicer, Loan number, Type each) and one notes box. All optional. This replaces MF-106's "Yes/No is enough".

**Status: In progress.** Tracker row MF-115. Matt Landsberg, Dec 4 2026, 1:58 PM ET (Gmail 1a2426c754e20f51, reply to confirm-back 1a23c7e8b18f43a0). Has a database file (mortgage_info v4) and rollback: needs the CRM Bot rule 27 review before merge, then one apply on TEST, after MF-106's file is applied. Not Live until merged, applied, deployed and checked signed in as a seller on TEST.

**What's built**

- `mortgage_info` v4 = v3 plus eleven optional questions shown only on Yes. Only untouched to-do copies move to v4; copies with saved answers keep their version and answers.
- Migration `20261204193000_mf115_additional_payoffs.sql` with drift check, readback and a guarded rollback (refuses unless v4 is the one active version and v3 exists, no-op on a second run, readback); mock `applyMortgageInfoV4` (marker 135). The SQL test builds v4 on a scratch database and checks it equals the app's own v4 list.
- Spec: [docs/specs/mf-115-additional-payoffs.md](docs/specs/mf-115-additional-payoffs.md)

**What's still missing**

- Rule 27 review, merge, apply on TEST, signed-in check.
- The Payoffs page does not yet list these additional payoffs; it reads only the mortgage list.

## Client page neighbours (CRM-CONTACT-LIST-TIMEOUT)

**How it should work.** Opening one client shows the previous and next client without loading every client. If that short read is missing or fails, the client still opens and the arrows are left off. The full client list still returns the same information, built in one pass, so today's list does not hit the 8 second limit. The Clients list itself still loads every client until a later change.

**Status: In progress.** The lead approved the design on Dec 4 2026. Pull request: [PR 541](https://github.com/Johncoester/cla-portal-demo/pull/541). Not Live. The database file is not applied on TEST. This pull request does not apply it.

**What's built**

- One set-based read builds the same client JSON the list already returned. The list keeps its arguments and its JSON.
- The client page asks for the previous and next client only. A missing or failed call does not block the page.
- A paged read is added for the later Clients list. This change does not switch the list page over to it.
- Spec: [docs/specs/crm-contact-list-timeout.md](docs/specs/crm-contact-list-timeout.md).

**What's still missing**

- Not applied on TEST. Do not mark Live until the database file is applied on TEST and someone checks a client there.
- The Clients list, pickers, pipeline, templates, saved views, and reports still load every client.
- About 110,000 clients is still too many to return in one list.

**Links**

- Spec: [docs/specs/crm-contact-list-timeout.md](docs/specs/crm-contact-list-timeout.md)
- Pull request: [PR 541](https://github.com/Johncoester/cla-portal-demo/pull/541)
- Database file: `supabase/migrations/20261204120000_crm_contact_list_fast.sql`
- Rollback: `supabase/rollbacks/20261204120000_crm_contact_list_fast.sql`

**Decisions**

- No new table, index, trigger, or permission rule. The row builder is not callable from the browser.
- Neighbours are ordered by lower-case name, then id. A name with an accent can sit beside a different client than the old on-screen sort.
- Cache stamp 202612041600 on the client page and the CRM readers that changed. The shell loads that page.

---

## Agent profile: no Transaction Coordinator by default (MF-124)

**How it should work.** An agent has no coordinator by default and presses a button to add one and their details. Nothing is required. Matt Landsberg, Dec 6 2026, 11:27 AM ET (Gmail 1a24c2ea923a7ccb), confirmed 11:39 AM ET (Gmail 1a24c3a0d255731f).

**Status: In progress.** Tracker row MF-124. Front end only, no database file. Not Live until someone checks it signed in as a listing agent and a buyer's agent on TEST.

**What's built**

- The coordinator list starts empty with an Add a transaction coordinator button; the details form opens on that button. The first-time Save says Save and continue, and the step has Continue without a coordinator. `js/pages/agent-tc-panel.js`, `js/pages/profile.js`.
- Spec: [docs/specs/mf-124-no-tc-default.md](docs/specs/mf-124-no-tc-default.md)

**What's still missing**

- Signed-in check on TEST as a listing agent and a buyer's agent.
- Matt did not name the screen that gets stuck. This covers the agent profile (the only agent screen that pushed a coordinator); asking Matt to confirm.

## Agent commission: type the amount on the task (MF-127)

**How it should work.** The agent can type their commission amount on the Commission information task. It is saved in Agent fees (the one place the number lives). Matt Landsberg, Dec 6 2026, 11:27 AM ET (Gmail 1a24c2ea923a7ccb), confirmed 11:39 AM ET (Gmail 1a24c3a0d255731f).

**Status: In progress.** Tracker row MF-127. Front end only, no database file. Not Live until someone checks it signed in as a listing agent and a buyer's agent on TEST.

**What's built**

- Commission ($) on the task is a typing box for the agent on that side; saving the task saves it to Agent fees first. Staff and the TC see a plainly read-only (grey) box that points to Agent fees. `js/data/commission-task-edit.js`.
- Spec: [docs/specs/mf-127-commission-task-amount.md](docs/specs/mf-127-commission-task-amount.md)

**What's still missing**

- Signed-in check on TEST as a listing agent and a buyer's agent.
- Why there are two commission areas at all is MF-131 (on hold, Matt is asking).


## Buyer spouse: remove "Marital status" (MF-119B)

**How it should work.** A buyer's Spouse information no longer asks "Marital status", the same as a seller's (MF-119 below). Matt's answer, Dec 4 2026, 7:16 PM ET (Gmail 1a2438fa9dec22f2, relayed by Matts Feed Back): "both buyers and sellers".

**Status: In progress.** Tracker row MF-119B (Requests row 580). Front end only, no database file. Not Live until someone checks it signed in as a buyer on TEST.

**What's built**

- `spouseAsksMaritalStatus(role)` in `js/pages/spouse.js` is now false for Client-Buyer as well as Client-Seller, so the Personal information Spouse section and the Spouse tab skip the question for every client. An answer already saved for a spouse rides along in a hidden box so saving does not erase it. The person's own Marital status on Personal information is unchanged (it still decides whether Spouse information shows, MF-098).
- Spec: [docs/specs/mf-119b-buyer-spouse-no-marital-status.md](docs/specs/mf-119b-buyer-spouse-no-marital-status.md)

**What's still missing**

- Signed-in check on TEST as a buyer (and a co-buyer).
- The Contacts page's Spouse line still lists a spouse's Marital status when one was saved earlier; nothing new is saved there now.

## Seller spouse: remove "Marital status" (MF-119)

**How it should work.** A seller's Spouse information no longer asks "Marital status". Buyers followed in MF-119B (above).

**Status: In progress.** Tracker row MF-119. Matt Landsberg, Dec 4 2026, 1:58 PM ET (Gmail 1a2426c754e20f51, reply to confirm-back 1a23c7e8b18f43a0). Front end only, no database file. Not Live until someone checks it signed in as a seller on TEST.

**What's built**

- `spouseAsksMaritalStatus(role)` in `js/pages/spouse.js`: false for Client-Seller. The Personal information Spouse section and the Spouse tab both skip the question for sellers. An answer already saved for a seller's spouse rides along in a hidden box so saving does not erase it.
- Spec: [docs/specs/mf-119-seller-spouse-no-marital-status.md](docs/specs/mf-119-seller-spouse-no-marital-status.md)

**What's still missing**

- Signed-in check on TEST.

## Seller spouse: "Is a Power of Attorney needed?" (MF-117)

**How it should work.** On a seller's Spouse information, the question "POA given" reads "Is a Power of Attorney needed?" (Yes/No). Buyers keep "POA given" until Matt asks for the same.

**Status: In progress.** Tracker row MF-117. Matt Landsberg, Dec 4 2026, 1:58 PM ET (Gmail 1a2426c754e20f51, reply to confirm-back 1a23c7e8b18f43a0). Front end only, no database file. Not Live until someone checks it signed in as a seller on TEST.

**What's built**

- `spousePoaLabel(role)` in `js/pages/spouse.js`: the new wording for Client-Seller, the old wording for everyone else. Used by the Personal information Spouse section and the Spouse tab. The saved key (`poaGiven`) is unchanged.
- Spec: [docs/specs/mf-117-spouse-poa-label.md](docs/specs/mf-117-spouse-poa-label.md)

**What's still missing**

- Signed-in check on TEST. Whether buyers should get the same wording is not decided.

## CRM edit keeps Owner and Company (CRM-LEAD-OWNER-RESET)

**How it should work.** Edit on a lead, client, or company opens with the owner and the company already on the record. Saving another field, such as City, does not replace the owner with Unassigned or the company with (none). Unassigned or (none) is saved only when the person picks that choice.

**Status: In progress.** Reported on TEST against main 91f00d5c. Saving City on lead Aaron Kowalski cleared owner Sloan Demo. Pull request: [PR 533](https://github.com/Johncoester/cla-portal-demo/pull/533). No database file. Not Live until someone checks it on TEST.

**What's built**

- The owner and company lists select the saved id even when only the letter case differs, and they keep the current owner when that person is not in the usual owner list.
- A company stored by name, with no company id, still shows that name.
- A save sends a blank owner or company only when that choice was actually changed, or when the list never contained the saved value.
- Spec: [docs/specs/crm-lead-owner-reset.md](docs/specs/crm-lead-owner-reset.md). An opportunity still has no Edit form. That button is a separate proposal, not this change.

**What's still missing**

- Not checked on TEST yet. Do not mark Live before that.
- Aaron Kowalski's owner was already cleared on TEST. Restoring Sloan Demo is separate from this fix.

**Links**

- Spec: [docs/specs/crm-lead-owner-reset.md](docs/specs/crm-lead-owner-reset.md)
- Pull request: [PR 533](https://github.com/Johncoester/cla-portal-demo/pull/533)

**Decisions**

- The owner list itself is unchanged. Sales Team is still not added for every new record. A person who already owns the record stays selected so a later edit does not wipe them.
- Cache stamp 202612041300 on the CRM edit screens. Main had published 202612041200.

## Phone and Company on a CRM deal (JN-CRM-DEAL-PARTIES-1)

**How it should work.** On a CRM deal, People on the file shows Role, Name, Email, Phone, and Company. A phone looks like the other phones in the CRM. A missing phone or company is blank.

**Status: In progress.** Janine Santos confirmed this on Dec 2 2026. Pull request: [PR 532](https://github.com/Johncoester/cla-portal-demo/pull/532). No database file. Not Live until someone checks a deal on TEST.

**What's built**

- The deal keeps the phone and company that the file's people read already returns. The demo does the same from the contact on the file.
- The people table adds Phone and Company. A blank stays empty. A phone is shown as xxx-xxx-xxxx.
- Spec: [docs/specs/jn-crm-deal-parties-1.md](docs/specs/jn-crm-deal-parties-1.md).

**What's still missing**

- Not checked on TEST yet. Do not mark Live before that.

**Links**

- Spec: [docs/specs/jn-crm-deal-parties-1.md](docs/specs/jn-crm-deal-parties-1.md)
- Pull request: [PR 532](https://github.com/Johncoester/cla-portal-demo/pull/532)

**Decisions**

- No new read. Phone and company were already on the people read and were being dropped.
- A person the viewer is not allowed to see still has a blank phone, the same as the blank email. The company still shows.
- Phone and Company are added after Email. Role, Name, and Email stay where they are.

---

## Order fields on a CRM deal (JN-CRM-FIELDS-1)

**How it should work.** A CRM deal shows the order's state, lender, loan officer, the buyer's agent's transaction coordinator, the listing agent's transaction coordinator, and CLA's processor. The same six are columns on Deals. They start hidden, like County. Search, sort, and deal filters can use them. The agent transaction coordinators are not CLA's transaction coordinator on the file.

**Status: In progress.** Janine Santos, Nov 27 2026 (Gmail 1a21e44825d25e5b) and Dec 1 2026 (Gmail 1a2338e0c896d16d). Not Live. The first database file is on TEST. The follow-up that keeps a company name out of Loan Officer is not applied on TEST. Pull request: [PR 498](https://github.com/Johncoester/cla-portal-demo/pull/498). Follow-up: [PR 499](https://github.com/Johncoester/cla-portal-demo/pull/499).

**What's built**

- The deal record shows the six fields. A blank one shows a dash.
- Deals, Manage columns, lists them. The usual columns stay on until someone turns these on.
- One read covers every deal on the list. The demo uses the same file parties the portal already stores.
- Spec: [docs/specs/jn-crm-fields-1.md](docs/specs/jn-crm-fields-1.md).

**What's still missing**

- `supabase/migrations/20261202130000_crm_deal_order_fields_loan_officer.sql` is not applied on TEST. Until it is, a lender contact that repeats the company name still shows as the Loan Officer on the hosted CRM. The fake-data demo already leaves that blank.
- A coordinator who is linked to an agent but is not a party on the file is not shown. A contact whose only "Loan Officer" mark is the CRM job title is not the loan officer.

**Links**

- Spec: [docs/specs/jn-crm-fields-1.md](docs/specs/jn-crm-fields-1.md)

**Decisions**

- State is the order's property state, not a word taken from the address.
- Buyer Agent TC and Listing Agent TC are those file roles, oldest first, the same way the CRM already reads the buyer agent and the listing agent.
- Processor is CLA's processor on the order.
- Loan Officer does not repeat the lender company. The lead's report on TEST: 3 of 12 deals with a lender contact store the same text as the lender name, including MD-26-97386 ("123 Test lender") and VA-26-97492 ("TowneBank Mortgage"). When those match, ignoring capital letters and spaces at the ends, Loan Officer is blank. A person marked Loan Officer on the file is still shown.

---

## Bank address on seller proceeds (MF-092)

**How it should work.** On the seller task "How you want your proceeds", choosing Wire transfer also asks "What is the address associated with this bank account?" The question is hidden for a check by FedEx or a check at settlement. Marking the task complete with Wire and a blank address asks the seller to fill it in. Switching away from Wire and back keeps what they typed, until they save a different payout method.

**Status: In progress.** Tracker item MF-092 (Requests row 525). Matt Landsberg, Portal Feedback Dec 1 2026, 11:26 AM ET, Gmail 1a2326dd12b46efb, confirmed Dec 1, 3:16 PM ET, Gmail 1a23340d083262bb. Database file `supabase/migrations/20261201193000_mf092_seller_wire_bank_address.sql`, not applied. Not Live until this is merged, that file is applied on TEST after MF-095, and Matt checks it. Rule 27 confirmed on the version-5 file. Pull request: [PR 495](https://github.com/Johncoester/cla-portal-demo/pull/495).

**What's built**

- seller_proceeds v5 adds that one question after the name on the account. It shows only when Wire transfer is selected, and it is required to mark the task complete. v5 is copied from MF-095's v4, so it does not put the $5,000 wire sentence back. The notes label is copied, not rewritten.
- Untouched to-do copies with no answers move to v4. Copies that already have an answer stay on their current version.
- The $5,000 wire note and "Anything else we should know?" are unchanged. Buyer, agent, and staff forms still open and save.

**What's still missing**

- The database file must be applied once on TEST after merge. CONNECT-5 (seller proceeds v3) has to be active first.
- Not checked on TEST yet.

**Links**

- Spec: [docs/specs/mf-092-seller-wire-bank-address.md](docs/specs/mf-092-seller-wire-bank-address.md)

**Decisions**

- One text field, not a separate street, city, state, and ZIP. Matt asked for that one question.
- Related to MF-029 and not a duplicate. MF-094, MF-095, MF-096, and MF-097 are separate.

---

## Go-live checklist (portal features only)

**How it should work.** Before the team lets people use the new portal, they walk a written checklist on TEST. The list covers portal features only: sign-in, roles, orders, documents, messages, and tasks. It is not a sign-off of full title production. The portal runs on Supabase and does not depend on Zoho. The team keeps testing title production before a full launch.

**Status: In review.** Tracker item GOLIVE-1. John Coester, Nov 17 2026, on a call. Docs only. No database file. Not Live. Pull request: [PR 331](https://github.com/Johncoester/cla-portal-demo/pull/331), merged under John's Nov 21 2026 8:09 PM ET rule (merge any PR once its required checks are green).

**What's built**

- [docs/GO_LIVE_CHECKLIST.md](docs/GO_LIVE_CHECKLIST.md): 46 numbered checks. Each one is a short line plus one line on how to check it, written from what the portal already does. John's six checks come first (Buyer Agent, Listing Agent, Transaction Coordinator, Processor, order entry, automated emails). A sign-off table and a "Not in this launch" section are at the end.

**What's still missing**

- The team has not walked the list on TEST yet. Nothing in the portal's behavior changes with this file.

**Links**

- Checklist: [docs/GO_LIVE_CHECKLIST.md](docs/GO_LIVE_CHECKLIST.md)

**Decisions**

- John, Nov 17 2026: this launch is portal features only, not full title production. Check it with fake data on testportal.clatitle.com.

---

## File Overview contact also shows on Contacts (MF-099)

**How it should work.** A person added on File Overview shows on Contacts. A buyer, seller, agent, lender, or transaction coordinator added from Parties is one contact, and the same email is not saved twice. Staff also see the Processor, the Preprocessor, and a salesperson on Contacts when File Overview already shows them. Buyers, sellers, and agents do not see people they should not see. Staff Parties still says Selling Agent Transaction Coordinator or Listing Agent Transaction Coordinator. Contacts still says Transaction coordinator.

**Status: In progress.** Matt Landsberg, Portal Feedback Dec 1 2026, 11:26 AM ET (Gmail 1a2326dd12b46efb), confirmed Dec 1 2026, 3:16 PM ET (Gmail 1a23340d083262bb). Tracker row MF-099 (Requests row 532). He thinks the person was a party to the transaction. No file number. Not Live until it is on TEST. No database file. Pull request: [PR 497](https://github.com/Johncoester/cla-portal-demo/pull/497).

**What's built**

- Contacts lists a buyer, seller, buyer's agent, listing agent, lender, or transaction coordinator added from File Overview, without a second contact for the same email.
- Staff Contacts also lists the Processor, the Preprocessor, and a salesperson who already show on File Overview when the file has no person row for them. Remove from order uses the same save as File Overview. The page does not make another lookup.
- Spec: [docs/specs/mf-099-file-overview-contacts.md](docs/specs/mf-099-file-overview-contacts.md).

**What's still missing**

- A closer typed in Edit order details is not a Contacts row. A lender company typed only in Edit order details, when Add lender was not used, stays on the Loan box and is not a separate Contacts row.

**Links**

- Pull request: [PR 497](https://github.com/Johncoester/cla-portal-demo/pull/497)
- Spec: [docs/specs/mf-099-file-overview-contacts.md](docs/specs/mf-099-file-overview-contacts.md)

**Decisions**

- Dec 1 2026: do not add a database row for the Processor, Preprocessor, or salesperson. Contacts reads the file it already loaded, so buyers, sellers, and agents do not see a new person. No extra page lookup.

## Additional instructions or notes (MF-094)

**How it should work.** The optional question that used to read "Anything else we should know?" reads "Additional instructions or notes". Matt asked for that on the seller's form and then said to use it everywhere else that same question appears. It stays optional. A note already typed stays with the task.

**Status: In progress.** Tracker row MF-094 (Requests row 527). Matt Landsberg, Portal Feedback Dec 1 2026, 11:26 AM ET (Gmail 1a2326dd12b46efb), confirmed Dec 1 2026, 3:16 PM ET (Gmail 1a23340d083262bb), answer C: "everywhere else also". Database file `supabase/migrations/20261201110000_mf094_notes_label.sql` (rollback in `supabase/rollbacks/`). Not applied. Not Live until this is merged, that file is applied on TEST, and someone checks it. Pull request: [PR 493](https://github.com/Johncoester/cla-portal-demo/pull/493).

**What's built**

- Personal information (buyer and seller, including a copy that was already saved) and How you want your proceeds ask "Additional instructions or notes".
- Task Templates, for an Admin or Super admin, lists the same wording.
- The answer key is still `notes`. Nothing new was added. Buyer agents, listing agents, and sales do not see this question.

**What's still missing**

- The database file is not applied on TEST. Until it is, the hosted portal still shows the old question, because that wording is stored with the template.
- Not Live. Matt has not been asked to test it yet.

**Links**

- Spec: [docs/specs/mf-094-additional-notes.md](docs/specs/mf-094-additional-notes.md)

**Decisions**

- Matt, Dec 1 2026, 3:16 PM ET: change the question everywhere it appears, not only on the seller screen he was looking at.
- The label is updated on the existing template versions. A saved copy reads the label from the version it already points at, so the new wording shows there too, and the saved note stays. This is a rename of one question, not a new template version.
- `20261131460000_mf094_added_to_order_email.sql` is a different change already on main. This item does not edit it.

---

## Seller proceeds wire sentence (MF-095)

**How it should work.** On How you want your proceeds, a seller does not see "Proceeds of $5,000.00 or more must be sent by wire transfer." That sentence is not CLA's policy for seller proceeds. It applies only when a buyer is bringing cash to close. The seller still chooses wire, overnight check, or a check at settlement, and still has to acknowledge that proceeds go to the seller of record. A buyer cash-to-close note is left as it is.

**Status: In progress.** Matt Landsberg, Portal Feedback Dec 1 2026, 11:26 AM ET (Gmail 1a2326dd12b46efb), Seller User item 4. Confirmed Dec 1 2026, 3:16 PM ET (Gmail 1a23340d083262bb). Tracker row MF-095 (Requests row 528). Database file `supabase/migrations/20261201120000_mf095_seller_wire_note.sql` (not applied). Needs a rule 27 review before merge. Not Live. Pull request: [PR 490](https://github.com/Johncoester/cla-portal-demo/pull/490).

**What's built**

- seller_proceeds v4 is v3 without the $5,000 wire note. The method question, the three options, the seller-of-record acknowledgment, the required checkbox, the notes label and the bank fields stay. The shell cache stamp is 202611315400.
- Only an untouched to-do copy with no answers moves to v4. A copy someone has started keeps its answers and still shows the old sentence.
- seller_proceeds v2 and v3 keep the sentence, so those older copies are unchanged.
- No buyer form, Cash to Close card, or accounting page gained or lost that sentence. There was no buyer cash-to-close note with that wording in the portal.

**What's still missing**

- The database file is not applied on TEST, so testportal.clatitle.com still shows the sentence until it is applied.
- A seller who already saved How you want your proceeds still sees the old sentence on that copy.

**Links**

- Spec: [docs/specs/mf-095-seller-wire-note.md](docs/specs/mf-095-seller-wire-note.md)

**Decisions**

- Matt, Dec 1 2026: remove the sentence from seller proceeds only. Do not invent another dollar amount. Do not add a bank address (MF-092) or change the notes label (MF-094).
- Copies with saved answers are not moved.

---

## Parties role matches Contacts (FF-119)

**How it should work.** The role on File Overview > Parties is the same role Contacts assigned. A transaction coordinator is not shown as the selling agent or the listing agent. Staff see Selling Agent Transaction Coordinator or Listing Agent Transaction Coordinator. Buyers, sellers, and agents see Transaction coordinator. The realtor who is the agent stays the agent. If that coordinator contact is the only agent on the side, the agent row stays.

**Status: In progress.** Tracker FF-119, row 522. Francis Santos, email Nov 30 2026, 4:19 PM ET (Gmail 1a22e546438b1362), confirmed Nov 30 2026, 4:45 PM ET (Gmail 1a22e6b74a570a23, item 3). Example file MD-26-97532. Database file `supabase/migrations/20261131470000_ff119_party_role.sql` (rollback in `supabase/rollbacks/`). Not applied. Not Live until this is merged, that file is applied on TEST, and someone checks it. Needs another builder's review before merge because the database file changes an order role (AGENTS.md rule 27).

**What's built**

- Parties and the Contacts Role column use one assigned role. A Transaction coordinator contact stored as Buyer Agent or Listing Agent, when another person is already that agent, shows as the coordinator.
- Staff titles are Selling Agent Transaction Coordinator and Listing Agent Transaction Coordinator. The stored roles stay Buyer Agent TC and Listing Agent TC.
- The database file repairs those stored rows and records the agent link. The link places the coordinator on every file that agent is on, including closed and demo files. The rollback removes those placed rows. It does not run on its own.

**What's still missing**

- The database file is not applied on TEST. Until it is, the order row is still the agent role for access and tasks. The screen already shows the coordinator title.
- Changing a contact's role on the edit form is FF-118, a separate pull request.
- A commission task copied onto the coordinator when they were saved as the agent is not moved. It still says Buyer Agent.

**Links**

- Spec: [docs/specs/ff-119-party-role.md](docs/specs/ff-119-party-role.md)
- Pull request: [PR 487](https://github.com/Johncoester/cla-portal-demo/pull/487)

**Decisions**

- The contact type Transaction coordinator plus the side of the order row is the assignment Contacts already shows. Parties reads that, not a second label map.
- The only agent on a side is not moved off the agent row. The same email counts as the same person, on the screen and in the database file.
- The link gives the coordinator the agent's files, including closed and demo files, the same way adding a coordinator in the portal does.
- FF-118 owns editing the role. This change does not add that control.

---

## Over-limit upload message (CONNECT-8)

**How it should work.** When someone picks a file that is over the size limit, the portal shows a clear error: "File is too large (max X MB)", where X is the real limit for that upload. The same message appears if the server refuses the file as too large (HTTP 413 / "Payload too large").

**Status: In progress.** John Coester, Nov 25 2026, 7:49 PM ET, Connect Live Test Checklist row 5.2 (Francis Santos). No database file. Cache stamp 202611312900. Row 6.4 (agreement templates) is not part of this and still waits on files from John.

**What's built**

- A shared helper formats the real byte limit and the standard message, and maps a server 413 / "Payload too large" to that message.
- Every upload path checks the size before sending bytes and uses that message: order documents, Place Order, Messages attachments, task and library uploads, the Email tab's computer-file attachments, CRM note files, CRM imports (2 MB), HR documents, staff-feedback screenshots (5 MB), and profile pictures (5 MB picked, 400 KB after cropping).
- Hint text no longer says "demo limit".
- Storage bucket limits were not changed. The deal-documents and hr-documents buckets still allow 25 MiB (26,214,400 bytes); the client check stays at 25,000,000 bytes (25 MB). The crm bucket is 25,000,000 bytes. staff-feedback is 5,000,000 bytes. agent-photos is 409,600 bytes (400 KB).

**What's still missing**

- The `ai-title-review` bucket on TEST (50 MiB, PDF only) has no portal upload path in this repo, so it was left alone.
- Agreement templates (checklist row 6.4) wait on files from John.

---

## Gmail emails on Messages (CONNECT-6)

**How it should work.** When staff send email from their own Gmail through the portal, that email shows on the order's Messages (Inbox) tab, not only on the Email tab. A reply in the same Gmail thread also shows there, on the order.

**Status: In progress.** John Coester, Nov 25 2026, 7:49 PM ET, Connect Live Test Checklist row 9.3 (Francis Santos, Fail, Nov 25 2026). Database file `supabase/migrations/20261131270000_connect_6_gmail_messages.sql`. Not applied on TEST yet. Pull request: [PR 458](https://github.com/Johncoester/cla-portal-demo/pull/458).

**What's built**

- Messages / Inbox lists Gmail threads already stored on the file (`deal_emails`) next to in-portal conversations, with an Email badge, including replies in the same Gmail thread.
- Staff with connected Gmail can reply from that conversation and can check for replies. Parties who can open the file see only mail they are on, never other people's bcc addresses, and are told to reply from the email they received.
- The staff Email tab is unchanged.

**What's still missing**

- The database file has to be applied on TEST after merge. This pull request adds a SECURITY DEFINER function, so it waits for a rule 27 review before merge.
- Open Orders icons still count Gmail unread for staff only (existing table row security).

**Links**

- Spec: [docs/specs/connect-6-gmail-messages.md](docs/specs/connect-6-gmail-messages.md)

**Decisions**

- Table RLS on `deal_emails` stays staff-only. Messages reads through `list_deal_emails`.
- `list_deal_emails` also requires the file's `is_demo` flag to match the viewer's, so a demo staff login cannot read a real file's emails even though `can_access_deal` would allow it. Non-staff results return null for `sent_by`, `mailbox_profile_id`, and `template_key`.
- No new Gmail secrets or scopes. TEST mailboxes already have `gmail.send` and `gmail.readonly`, and sync is already running.

## Transaction coordinator conversations on their side (CONNECT-7)

**How it should work.** When a buyer's or listing agent's transaction coordinator starts a conversation, they can add the parties on their side of the order (buyer-side: the buyer, the buyer agent, and the buyer's lender; seller-side: the seller and the listing agent), plus CLA Title staff on the file. They cannot add the other side.

**Status: Done (on TEST, waiting on the team's retest of row 4.3).** John Coester, Nov 25 2026, 7:49 PM ET, Connect Live Test Checklist row 4.3. Database file 20261131280000_connect_7_tc_recipients.sql applied once on TEST (version 20261126072408). Pull request: [PR 459](https://github.com/Johncoester/cla-portal-demo/pull/459), merged Nov 26 2026, 2:23:26 AM ET (347bd915).

**What's built**

- Start conversation already listed whoever the recipient query returned. The query now uses the same side logic as the rest of the portal (`outside_roles` / `linked_agent_roles`), so a coordinator is on their agent's side and sees those parties, including the lender on the buyer side.
- Creating the conversation already refused the other side. The lender is now buyer-side there too, so a buyer-side coordinator can include them.

**What's still missing**

- A coordinator still cannot invite someone who has no portal login.


**Links**

- Spec: [docs/specs/connect-7-tc-conversation-parties.md](docs/specs/connect-7-tc-conversation-parties.md)

---

## Personal information questions and Seller Proceeds wording (CONNECT-5)

**How it should work.** The buyer's Personal Information task asks the six Yes/No questions Francis listed (attending the closing, leaving town, currently getting divorced, primary residence, wants a survey, first-time home buyer in MD). The seller's Personal Information task uses the four Yes/No wordings she listed (subject to ground rent, subject to front foot benefit, property is homestead, tenants at/after closing). The Seller Proceeds task asks "Proceeds Instructions: Overnight Check or Wire?" and shows that proceeds must go to the SELLER OF RECORD (or the Entity/Trust). A buyer signed in to an order sees every active buyer-side task from the template.

**Status: In progress.** John Coester, Nov 25 2026, 7:49 PM ET, Connect Live Test Checklist rows 2.1 and 2.2. Database file 20261131240000_connect_5_questions_wording.sql (apply once on TEST). Pull request: [PR 456](https://github.com/Johncoester/cla-portal-demo/pull/456).

**What's built**

- personal_info v10 and seller_proceeds v3 are wording-only versions of v9 and v2. Keys, types, roles, required flags, states and options are unchanged. MF-074 (seller-only forwarding address) and citizenship as a typed line are untouched.
- Untouched to-do copies with no answers move to the new versions. Copies with saved answers stay on their current version.
- A buyer's visible task list is checked against the active Client-Buyer templates (Upload identification, Personal information, Title vesting, Lender information, Home warranty). On TEST, recent buyer files already had a copy of each.

---

## Seller mortgages on Payoffs (CONNECT-4)

**How it should work.** The lender and loan the seller enters on Outstanding Mortgage Information show on the order's Accounting > Payoffs page. The processor adds each one as a payoff tab with one click (or all at once), so the lender, phone and loan number are filled in and the payoff is ready to order. Amounts stay blank until the payoff statement comes in.

**Status: Done (on TEST, waiting on the team's retest of row 7.2).** John Coester, Nov 25 2026, 7:49 PM ET, Connect Live Test Checklist row 7.2. No database file. Pull request: [PR 452](https://github.com/Johncoester/cla-portal-demo/pull/452), merged Nov 25 2026, 9:56 PM ET (7a76526c).

**What's built**

- Payoffs > "From the seller's Outstanding Mortgage task": lender, phone, loan #, type; "On First Payoff" when it is already a payoff (matched by loan number, else by lender name); "Add as Second Payoff" for the next free tab; "Add all" when several are waiting.
- The add uses the existing payoff save, so the same rules, read-only roles and change log apply. A note on the payoff says it came from the seller's task.

**What's still missing**

- Nothing is added without the processor's click. Automatic creation when the seller finishes the task would need a database change and a rule 27 review.
- At most four payoffs per file, as today.

**Links**

- Spec: [docs/specs/connect-4-seller-payoffs.md](docs/specs/connect-4-seller-payoffs.md)

---

## Personal Information answers on Contacts (CONNECT-3)

**How it should work.** When a buyer or seller saves their Personal Information task, the processor sees their answers and their spouse's on the order's Contacts tab, and can copy a new name or phone onto the contact with one approval click. A client's save never changes the contact by itself (checklist row 7.7).

**Status: Done (on TEST, waiting on the team's retest of rows 7.3 and 7.7).** John Coester, Nov 25 2026, 7:49 PM ET, Connect Live Test Checklist rows 7.3 and 7.7. No database file. Pull request: [PR 451](https://github.com/Johncoester/cla-portal-demo/pull/451), merged Nov 25 2026, 8:48 PM ET (fdcfef42).

**What's built**

- Contacts > From Personal Information: one card per buyer and seller with address, marital status, citizenship, entity, POA and spouse.
- Review answers: side-by-side name and phone; blank contact fields start ticked, different values start unticked; Save to contact uses the existing contact save.

**What's still missing**

- Address, marital status, citizenship and spouse have no contact field; they are shown, not copied. Vesting and deed wording is still typed by the title team.
- No automatic copy without a staff click. Whether answers should copy into the contact automatically is with John (asked Nov 25 2026); nothing changes until he answers.

**Links**

- Spec: [docs/specs/connect-3-personal-info-contacts.md](docs/specs/connect-3-personal-info-contacts.md)

**Decisions**

- Email is never copied from the form: it is the sign-in and portal email address. Staff change it with Edit.

---

## Portal email sender (OUTBOX-SEND-1 / OUTBOX-SEND-2)

**How it should work.** Automatic portal emails (fee notices, reminders, scheduling, title package, Task Builder emails) wait in the outbox. Every minute a job sends them from the file's processor's own Gmail (the same connection as Send on a file), and each email shows sent (with the time), not sent, skipped or held, with the reason, on the Reminder Outbox page. A switch decides Test mode (only clatestportal+ test addresses) or Live; it starts in Test mode and only the database owner can change it.

**Status: Partial.** Tracker item OUTBOX-SEND-1 (row 466). John Coester, Nov 24 2026, 11:06 AM ET (t2041u) and 12:24 PM ET ("Send reminders from the file's processor"). Database file 20261131000000_outbox_sender.sql (applied on TEST). Pull requests: [PR 436](https://github.com/Johncoester/cla-portal-demo/pull/436) and OUTBOX-SEND-2 (no database file).

**What's built**

- Statuses queued / sending / sent / failed / skipped / blocked with a reason, retries only for temporary Google problems, no double sends, and the 633-email backlog marked skipped ("pre-sender backlog, not sent").
- Sender = the file's processor's connected Gmail. No processor, an inactive processor, or a Gmail that is not connected or was revoked: not sent, with the reason.
- send_blocked and the TC-only rule are checked again at send time. Wire instruction files are never attached.
- The Reminder Outbox page shows the real status, sent time and reason.

- GMAIL-ONLY-A (John, chat 9:32 AM ET Nov 29 2026; tracker row 513): **no fallback sender** (John dropped the portal@clatitle.com fallback on Nov 29). When emails fail because the processor's Gmail is not connected or needs reconnecting, they get one bell alert per failure burst and a banner "Your emails aren't sending. Connect your Gmail (Profile Setting > Gmail > Connect)." Connecting clears both. Database file 20261131430000_mf090_gmail_not_connected_alert.sql. Spec: [docs/specs/gmail-only-sender.md](docs/specs/gmail-only-sender.md).

- GMAIL-ONLY-B (John, chat 9:32 AM ET Nov 29 2026; tracker row 514): connecting (or reconnecting) Gmail puts that processor's emails that failed in the last 7 days because Gmail was not connected back in the queue, once each (outbox.gmail_retry_at; never twice). While retry_safe_only is on (default, TEST), a retried email goes only to clatestportal+ test inboxes; anything else, including real staff @clatitle.com mailboxes, is held with the reason. Database file 20261131440000_mf091_gmail_retry_after_connect.sql. Spec: [docs/specs/gmail-only-sender.md](docs/specs/gmail-only-sender.md).

- GMAIL-ONLY-C (John, chat 9:32 AM ET Nov 29 2026; tracker row 515): Admin > Gmail Status lists every active staff member as Connected or Not connected, with the emails not sent in the last 7 days. Admins and Super admins only. Also N1 from the PR 481 review (a blank cc/bcc element now holds a retry). Database file 20261131450000_mf092_gmail_status_admin.sql. Spec: [docs/specs/gmail-only-sender.md](docs/specs/gmail-only-sender.md).

- GMAIL-ONLY-D (John, chat 9:32 AM ET Nov 29 2026; tracker row 516): the file's Email and Messages tabs show each automatic email on the file that was not sent, with its plain reason, to Admins, Processors, Preprocessors and TCs (the people the outbox already lets read it). No database change. The task Remind / history line (`taskNotSentLine`) is ready for CONNECT-REMIND (PR 454) to use once John approves it.

- GMAIL-ONLY-E (John, chat 9:32 AM ET Nov 29 2026; tracker row 517; Connect checklist #2, row 1.4): someone with a portal login added to another order gets one "You've been added to order {file number}" email with the link, from the Gmail of the staff member who added them, through the outbox (so A-D apply). Not for someone new getting the portal invite, and never twice per person and file. Database file 20261131460000 (rule 27).

**What's still missing**

- John: create the Vault token that starts the every-minute job (one SQL line). Steps in [docs/specs/outbox-sender.md](docs/specs/outbox-sender.md).
- The From column on the Reminder Outbox page still shows the address the email was queued with (often portal@); the sent email itself is from the processor and is on the file's Email tab.
- Live mode on production.

**Links**

- Spec: [docs/specs/outbox-sender.md](docs/specs/outbox-sender.md)

---

## Agent fees flow

**How it should work.** When CLA staff open a file, they enter each agent's fees for their side (listing agent and buyer's agent): the commission as a percent or a dollar amount, which always stay in sync with each other using the sales price; an admin fee (paid by the buyer for the buyer's agent and by the seller for the listing agent unless changed); and up to 5 other fees, each with a description, an amount and who it's paid to. Each agent sees and can change their own side in the portal. Before saving, they see a "You're changing X from $A to $B" check, and the fee is then marked "Agent confirmed". A TC can confirm for the agent. Once confirmed, the agent's figure wins. Staff can still change it, but they must give a reason, and the agent is told straight away (old value, new value, reason, who). When an agent changes a fee, the processor, pre-processor and TC on the file are told, in the portal and by email. The fees go straight onto the right lines in Accounting, and from there onto the Closing Disclosure (CD) and the ALTA settlement statement, which can also be generated as PDFs. Buyers and sellers never see commissions or agent fees. Every change is kept in a history: who, when, old value, new value, reason, and whether staff, the agent or the TC made it.

**Status: Built (AF-1 to AF-7 Live on TEST as of Nov 13 2026, fix [PR 259](https://github.com/Johncoester/cla-portal-demo/pull/259); AF-8 Live on TEST as of Nov 14 2026, [PR 274](https://github.com/Johncoester/cla-portal-demo/pull/274)).**

| Step | What | Status |
|---|---|---|
| AF-1 | Fee records and change history (database only) | Live on TEST, [PR 225](https://github.com/Johncoester/cla-portal-demo/pull/225) |
| AF-2 | Staff entry and agent view; buyers and sellers can't see fees | Live on TEST, [PR 227](https://github.com/Johncoester/cla-portal-demo/pull/227) |
| AF-3 | Agent or TC changes: "You're changing X from $A to $B", "Agent confirmed", notices to staff | Live on TEST, [PR 235](https://github.com/Johncoester/cla-portal-demo/pull/235) |
| AF-4 | Notice to the agent when staff change a confirmed fee | Live on TEST, [PR 236](https://github.com/Johncoester/cla-portal-demo/pull/236) |
| AF-5 | Fees post to Accounting automatically | Live on TEST, [PR 237](https://github.com/Johncoester/cla-portal-demo/pull/237) |
| AF-6 | "Generate CD" and "Generate ALTA" PDF buttons | Live on TEST, [PR 238](https://github.com/Johncoester/cla-portal-demo/pull/238) |
| AF-7 | Follow-ups: one place for commissions, agent task without fee questions, walkthrough test (Owner: Claude) | Live on TEST, Nov 13 2026. [PR 257](https://github.com/Johncoester/cla-portal-demo/pull/257) + fix [PR 259](https://github.com/Johncoester/cla-portal-demo/pull/259), migrations 20261119030000 and 20261119180000 applied on TEST |
| AF-8 | The old "Commission information" agent task goes through Agent fees (Owner: Claude) | Live on TEST, Nov 14 2026. [PR 274](https://github.com/Johncoester/cla-portal-demo/pull/274), migration 20261123010000 applied on TEST |

**What's built**

- AF-1 (database only, nothing on screen yet): each file keeps, per agent side, a commission (% and $ always in step with the sales price), an admin fee with who pays it, and up to 5 other fees. Each fee records whether staff, the agent or a TC set it, and who confirmed it and when. A history keeps who, when, old value, new value, reason and source. Staff can't change a fee the agent or TC confirmed without a reason. When the sales price changes, each commission is worked out again and the change goes in the history.
- AF-2: an **Agent fees** box. Processors (and pre-processors on their files, and admins) see both agent sides and can edit them; other CLA staff on the file see them read only; each agent sees and edits only their own side; buyers and sellers never see it. In the edit window, typing the commission % fills in the $ (or the other way round) from the sales price. Admin fee with Paid by, up to 5 other fees (description, amount, paid to, paid by). When the agent confirmed the side, staff must type a reason before saving. A "Change history" button lists every change (when, who, was, now, reason). The box shows "Not confirmed by the agent yet", "Agent confirmed", "Confirmed by TC", or "Agent confirmed, then changed by CLA staff".
- FF-101c (Francis Nov 18 11 AM meeting notes, confirmed by John Nov 18 2:13 PM ET): the Agent fees box is no longer on File Overview. The listing agent's commission sits under **Listing (Seller's) Agent tasks**, and the buyer's agent commission sits under **Buyer's Agent tasks**, for every role that used to see them on the overview (staff, agents, TCs). Accounting still shows a read-only summary. Commission fields are unchanged (broker fee / payout is FF-101b).
- AF-3: when an agent (or a TC for the agent) saves, they first see "You're changing … from $A to $B" (or "You're confirming these fees as they are"), with "Yes, save and confirm" and "Go back" (which keeps what they typed). Saving marks the side "Agent confirmed" or "Confirmed by TC". The TC sees Agent fees under the agent task sections on Tasks. When an agent or TC changes or confirms fees, the file's processor, pre-processor and TC get a portal notice (who, the file, old and new values) and an email is queued for each. When a TC confirms, the side's agent is told too.
- AF-4: when CLA staff change fees the agent (or TC) confirmed, the side's agent gets a portal notice and a queued email: who changed it (marked "CLA Title"), old and new values, and the reason. It says no re-approval is needed. Nobody else is told, and nothing is sent when staff change fees nobody has confirmed yet.
- AF-5: every agent fee posts to the file's Accounting fee ledger by itself. Each fee is one line under ALTA "Commission" and CD section H, paid by the fee's payer. The payee is the agent's company (or "Buyer's Agent" / "Listing Agent" when it has none), or the other fee's "paid to". A line is kept in step when the fee or the sales price changes, and retired (never deleted) when the fee is removed. If a processor changes the line by hand on the Accounting tab, automatic posting leaves it alone from then on.
- AF-6: Accounting's Closing Disclosure and Settlement Statement tabs stay, and each has a **Generate CD** / **Generate ALTA** button. It opens the print window with the file's document name filled in (for example "MD-26-97262 - Closing Disclosure - TEST") so it can be saved as a PDF. The agent fees appear in CD section H and the ALTA "Commission" section.
- The overview's old "Earnest & commissions" box is now "Earnest money" (EMD held by only) for everyone; commissions show only in the Agent fees box (AF-7).
- AF-7 (follow-ups, Nov 13; John assigned them to Claude): **one place for commissions.** Place Order now has, for each agent side, Commission % and $ (typing one fills the other from the purchase price) and an admin fee; they are saved as the file's Agent fees once the agents are added. Edit order details, Accounting > Contract figures and the TC's contract figures no longer take a commission: they point to the Agent fees box, and Accounting shows both sides read only. The database file moves any commission still on an order into Agent fees (in the change history), empties the order's old commission fields so buyers and sellers can't read them, and refuses a commission written to the order again with a plain message. The agent's "Confirm Your Transaction Information" task no longer asks for a commission or fees; it points to the Agent fees box. Answers agents already sent are still shown.
- AF-7 walkthrough: `tests/e2e-roles/specs/agent-fees.spec.js` (Processor enters, listing agent sees only their side and confirms, a staff change needs a reason, the buyer never sees agent fees, the task points to the box) and Place Order agent fees in `order-entry.spec.js`.
- AF-7 follow-up (Nov 14, [PR 259](https://github.com/Johncoester/cla-portal-demo/pull/259)): after the one-place database file was applied on TEST, every save of an order failed with a permission error, including a normal Place Order. The follow-up database file lets a signed-in user save an order again. Writing an old commission is still refused with the plain Agent fees message. Not Live until that file is applied on TEST and Place Order is checked there.
- AF-8 (John, Nov 14; assigned to Claude): the old agent task **Commission information** saved the agent's commission only on the task, so Accounting > Contract figures, the CD and the ALTA statement showed "Not entered yet" (MD-26-97260 $28,500, VA-26-97304 $20,000). The database file moves each saved commission into that side's Agent fees where the side has none (% worked out from the sales price, Paid by kept, source agent; a submitted task counts as the agent confirming it, an unfinished draft does not), logs every move or anything it couldn't move in the change history, and posts it to Accounting. A new version of the task asks for Brokerage, License ID and Notes only, with a note pointing to the Agent fees box; open copies move to it and keep their answers. A guard refuses a commission sent to the task from an old page, with a plain message.
- Agents' earlier "Confirm Your Transaction Information" submissions are kept (every version), and the file's processor gets an in-portal notice when they submit or revise it.
- The Accounting fee ledger already has a "Commission" section that shows on the CD (section H, "Other") and on the settlement statement.
- The portal has an in-portal notifications list, and Accounting fee changes are already logged.
- NOTIF-COUNT-TIMEOUT (Leader investigation, Dec 4 2026; tracker row 573): the bell count reads at most 100 unread notifications and shows 99+ from 100 up, so it no longer reads every unread row (client-only, no database file). Not built: the Documents tab is also slow for outside people on a file with thousands of documents (they still walk every document); that needs its own reviewed database change.

**What's still missing**

- Notice emails are queued in the portal's outbox but never sent on TEST (the TEST portal sends no email). Sending them needs the production mail switch, which is John's call.
- A sales price change re-posts the commission in the database (TEST); the demo (mock) portal re-posts only when the fees are saved.
- "Generate CD" and "Generate ALTA" make the PDF with the browser's own "Save as PDF". The portal doesn't store the PDF on the file.
- Other fees are added in the Agent fees box, not on Place Order (Place Order has commission and admin fee only).

**Links**

- Spec: [docs/specs/agent-fees-flow.md](docs/specs/agent-fees-flow.md)
- Related pull requests: [PR 23](https://github.com/Johncoester/cla-portal-demo/pull/23) (agent tasks), [PR 53](https://github.com/Johncoester/cla-portal-demo/pull/53) (agent task submit on TEST), [PR 100](https://github.com/Johncoester/cla-portal-demo/pull/100) (agent commission form fields), [PR 134](https://github.com/Johncoester/cla-portal-demo/pull/134) (Place Order earnest and commissions), [PR 187](https://github.com/Johncoester/cla-portal-demo/pull/187) (earnest and commissions kept in sync with Accounting)

**Decisions**

- Agent-confirmed fees win. Staff changes need a reason and notify the agent.
- Agents never write fee tables directly, only through a server function checked against their own side.
- Commission can be entered as % or $, and the two always stay in sync using the sales price.
- Each agent side has a commission, an admin fee (default payer: buyer for the buyer's agent, seller for the listing agent, changeable per file) and up to 5 other fees (description, amount, paid to). All of them post to Accounting automatically.
- A staff change to an agent-confirmed fee only notifies the agent. There's no re-approval.
- When an agent changes a fee, the processor, pre-processor and TC on the file are told, in the portal and by email.
- Buyers and sellers never see commissions or agent fees.
- Keep the live CD and Settlement Statement tabs, and add "Generate CD" and "Generate ALTA" PDF buttons.
- A TC can confirm fees for the agent. It's logged as confirmed by the TC, and the agent is notified.
- John answered all seven open questions on Nov 12 at 2:33 PM ET. See the spec.
- Queue: John started the build on Nov 12 at 8 PM ET (t1566u, "Start a second builder tonight"), alongside the bug fixes. Merges stay one at a time.
- Follow-ups (John, Nov 13): one place for commissions (the older commission boxes point to Agent fees instead of keeping a second copy), remove the fee questions from the agent's task, add a walkthrough test, AF-1 choices approved as written. Assigned to Claude; John waived rule 9 for this build (the walkthrough on main was failing for unrelated buyer/seller tests).
- AF-1 choices (approved as written by John, Nov 13): a commission can't be saved until the file has a sales price, so % and $ can always be checked against it. The commission and other fees also record who pays them, with the same defaults as the admin fee (buyer for the buyer's agent, seller for the listing agent). When staff change a confirmed fee, the record of who confirmed it stays, so every later staff change still needs a reason. A fixed-$ commission bigger than a new, lower sales price switches to keeping its %. A TC can confirm the side of an agent on their team; the file's own TC can confirm either side. A refinance has no agent fees.
- Nov 14: the list of old commission keys stays the same. A signed-in user can save an order that does not write those keys. Writing an old commission still shows the plain Agent fees message, not a permission error. AF-7 stays not Live until that permission fix is applied on TEST and Place Order is checked there.
- FF-101c (Nov 18): move the existing Agent fees block under the agent task sections; do not change the commission fields in this item (FF-101b adds broker fee / total / payout).

---

## Commission under agent task sections (FF-101c)

**How it should work.** On Tasks, the listing agent's commission and fees sit under the Listing Agent task section, and the buyer's agent commission and fees sit under the Buyer's Agent task section. File Overview no longer shows the Agent fees box. Staff, agents and TCs who already saw Agent fees still see the same fields in the new place. Accounting still shows commissions read only. Buyers and sellers never see them. Broker fee, total and payout methods are a separate item (FF-101b).

**Status: In progress.** Tracker row FF-101c. Francis Santos, Nov 18 2026 11 AM meeting notes; confirmed by John Coester Nov 18 2026 2:13 PM ET. Pull request: [PR 351](https://github.com/Johncoester/cla-portal-demo/pull/351). Not Live until checked on TEST and migration `20261125260000_ff101c_agent_fees_tasks_location.sql` is applied on TEST (message wording only).

**What's built**

- Agent fees removed from File Overview (staff and TC).
- Each side's reusable Agent fees card sits under that side's task section on Tasks (`buyer-agent` / `listing-agent`).
- Edit order details, Accounting pointers and the commission task note point to Tasks.
- Accounting > Contract figures / Basic Info still shows the read-only commissions summary.
- Walkthrough and unit tests look for Agent fees under the task sections.
- Cache stamp `202611246500`.

**What's still missing**

- Not checked on TEST yet. Do not mark Live before that.
- Database file for refusal / note wording not applied on TEST yet.
- FF-101b (broker fee, total, payout methods) is separate.

**Links**

- Spec: [docs/specs/agent-fees-flow.md](docs/specs/agent-fees-flow.md)
- Source: Francis, Portal review Nov 18 2026 11 AM (Gmail 1a1ef9d3d862da08); John confirmed Nov 18 2:13 PM ET via Francis Feedback.

**Decisions**

- Move the existing block only; do not edit commission fields in this PR (avoid conflict with FF-101b).
- Keep `data-agent-fees` / `data-agent-fee-side` so Accounting and the walkthrough keep working.

---

## CD / ALTA generation

**How it should work.** The Closing Disclosure (CD) and the ALTA settlement statement are built from the file's Accounting fee ledger, so every fee is entered once and lands in the right section of both documents.

**Status: Built (Live on TEST through AF-5 and AF-6).**

**What's built**

- A file's Accounting tab has two live views, **Closing Disclosure** (pages 1-5) and **Settlement Statement**. Both are built from the fee ledger whenever they're opened, and both can be printed.
- Every ledger line has a CD section and an ALTA section. A commission line goes to CD section H ("Other") and to the ALTA "Commission" section.
- CD page 5 lists the buyer's and seller's real estate brokers from the file's agents.
- AF-5: every agent fee (commission, admin fee, other fees, per side) posts to the ledger by itself, so it lands in CD section H and the ALTA "Commission" section with no re-entry.
- AF-6: **Generate CD** and **Generate ALTA** buttons on those tabs open the print window with the file's document name filled in, to save as a PDF.
- The Accounting and payoffs database files, plus the feature-switch table (`private.features`), are a verbatim record of what is already on TEST. They do not load on a fresh database by themselves. TEST's base permission helpers (`private.me_role`, `private.can_access_deal`, and the others they call) and the deal columns those helpers use are not in the repo. A full TEST schema export is the next separate item. John Coester asked for the copy on Nov 15 2026, 9:56 AM ET, and for this label on Nov 15 2026, 1:22 PM ET. Nothing is applied again, and this copy is not marked Live.

**What's still missing**

- The generated PDF is saved by the browser ("Save as PDF"); the portal doesn't store it on the file.

**Links**

- Spec: none yet. The agent fees parts are in [docs/specs/agent-fees-flow.md](docs/specs/agent-fees-flow.md) (requirement 5).
- Related pull requests: [PR 237](https://github.com/Johncoester/cla-portal-demo/pull/237) (AF-5, agent fees post to the ledger), [PR 238](https://github.com/Johncoester/cla-portal-demo/pull/238) (AF-6, Generate CD / ALTA). The CD and Settlement Statement views were built before the repo's current pull request history. The TEST database files copied into the repo, including the feature-switch table, are in [PR 288](https://github.com/Johncoester/cla-portal-demo/pull/288).

**Decisions**

- One fee ledger feeds both the CD and the settlement statement. Nothing is entered twice.
- Keep the live Closing Disclosure and Settlement Statement tabs (view and print), and add "Generate CD" and "Generate ALTA" buttons that create a PDF (John, Nov 12).

---

## Accounting sidebar (FF-061)

**How it should work.** On a file, the Closing menu stays as it is. Accounting is its own section below that menu. It lists Ledger, Receipts, Disbursements, Account Balances, Balancing, and Loan Funding, in that order. The same six links sit in the accounting page's own section list, directly under Closing. Someone who cannot see Accounting today still does not see the section. Loan Funding opens the existing Funding page, and only for someone who could already open Funding.

**Status: In progress.** Not on TEST yet. Pull request: [PR 323](https://github.com/Johncoester/cla-portal-demo/pull/323).

**What's built**

- The file sidebar keeps Scheduling Details and the buyer's Closing appointment. Accounting is a separate section under the file links, for the same people who could open Accounting before.
- Ledger is the existing fee ledger. Receipts, Disbursements, Account Balances, and Balancing are pages on the same Accounting address, filled from that test ledger. They are not a bank balance, a deposit, a printed check, or a wire.
- Loan Funding is the existing Funding page. It stays a separate Funding link for someone who can open Funding but cannot see Accounting.
- The Closing charges list (sections A through N) is unchanged. Fee ledger is no longer under CLA tools. It is Ledger under Accounting.

**What's missing**

- Not checked on TEST yet. No database change.

**Links**

- Spec: [docs/specs/accounting-sidebar.md](docs/specs/accounting-sidebar.md).
- Source: Francis Santos, Nov 12 2026, 1:53 PM ET (Gmail 1a1d11bd4bd135f8), confirmed Nov 17 2026, 1:55 PM ET (Gmail 1a1eaddb3dcfc5d6), tracker FF-061.

**Decisions**

- Routes stay `#/deals/:id/accounting` and `#/deals/:id/funding`. The new pages are `?v=receipts`, `?v=disbursements`, `?v=balances`, and `?v=balancing` on the accounting page that already exists.
- The figures are the test ledger the file already has. Nothing is read from a bank, and nothing is written to TEST or production.
- FF-103 moves this menu. Ledger, Receipts, Disbursements, Account Balances, and Balancing stay as tabs on the Accounting page. They are no longer separate rows in the file sidebar.

---

## File sidebar (FF-103)

**How it should work.** Inside a file, a Processor or Super admin sees the left sidebar in this order: File Overview, Tasks, My Tasks, Inbox, Email, Documents, then ORDER (General and Title), then CLOSING (Charges), then one Accounting item, then PREVIEW (Closing Disclosure and Settlement Statement). General, Title, and Charges fold with a chevron. The second menu column inside the file is gone. Each page that column opened is still a direct sidebar link, except Ledger, Receipts, Disbursements, Account Balances, and Balancing, which stay as tabs on the Accounting page. The Accounting page itself, including the balance summary, is unchanged. A person who could not open a page still does not see it. A buyer or seller keeps the shorter menu.

**Status: In progress.** Not on TEST yet. Tracker item FF-103. Not Live.

**What's built**

- The file sidebar for someone who can already open Accounting follows the order Francis confirmed.
- General opens the existing Basic Info, Contacts, Loan check, Earnest & Commissions (the earnest block already on Basic Info), Taxes & Prorations, Payoffs, and Other Contacts.
- Title opens the existing CPL, Policy Info & Rates, Commitment (Schedule A), and Final Policy pages.
- Charges opens the existing charge sections A, B, C, E, F, G, H, J, K/M, and L/N.
- Accounting is one sidebar item. It opens the ledger. Ledger, Receipts, Disbursements, Account Balances, Balancing, and Loan Funding (when that person could already open Funding) are tabs on that page.
- Closing Disclosure, Settlement Statement, Prorations, CD details & escrow, Payment summary, and Edit history are sidebar links.
- Scheduling Details, Agreements, Activity, Post-Closing, E-Recording, and Wires stay reachable.
- Someone who cannot see Accounting keeps the previous shorter file menu, including Funding when they could already open it.

**What's missing**

- Not checked on TEST yet. No database file.
- There is no Properties page today, so the menu does not add one. The address and parcel stay on File Overview.

**Links**

- Spec: [docs/specs/file-sidebar.md](docs/specs/file-sidebar.md).
- Related: [Accounting sidebar (FF-061)](#accounting-sidebar-ff-061).

**Decisions**

- No new pages and no database change. Each label opens a page the portal already has.
- Loan opens the existing Title loan check. Commitment opens the existing Schedule A page. Earnest & Commissions opens Basic Info, where earnest money and the commission summary already sit.
- Other Contacts stays under General because that page already existed in the second column.
- The shell cache stamp is 202611247600.
- On a phone, the This File menu is behind a button (JC-MOBILE-1).

---

## Mobile This File menu (JC-MOBILE-1)

**How it should work.** On a phone, the This File sidebar (File Overview, My Tasks, Inbox, Documents, Scheduling Details, and the rest of the file links) starts closed behind a This File button that sits in the page, so the menu never covers the property address or order details. Tapping the button opens a drawer with a dimmed backdrop. Tapping a file tab, Close, the dimmed area, or Escape closes it. On a computer the left sidebar is unchanged. A buyer or seller who already uses the light file shell (no sidebar) is unchanged.

**Status: Live.** Tracker item JC-MOBILE-1. [PR 430](https://github.com/Johncoester/cla-portal-demo/pull/430), merged bbaeec6e Nov 23 2026, 6:04 PM ET. Source: John mobile video Nov 23 2026 3:34 PM ET, confirmed Nov 23 5:04 PM ET. No database file.

**What's built**

- On viewports 860px and narrower, This File is a button in the page flow. The file links are hidden until the button is tapped.
- The open menu is a left drawer with a Close button and a backdrop. A tab, Close, the backdrop, or Escape closes it.
- The computer sidebar, Show portal menu, and the buyer/seller light shell are unchanged.

**What's missing**

- The oversized sticky order header on a phone is a separate item (JC-MOBILE-2).

**Links**

- Spec: [docs/specs/file-sidebar.md](docs/specs/file-sidebar.md).
- Related: [File sidebar (FF-103)](#file-sidebar-ff-103).

**Decisions**

- The phone breakpoint stays 860px, the same one the sidebar already uses.
- No database change.

---

## Mobile order header (JC-MOBILE-2)

**How it should work.** On a phone, the large order header (order number, stage, property address, price, buyers and sellers, opened and county, settlement and disbursement dates) scrolls away with the page. It does not stay pinned to the top and take up half the screen. On a computer the header still stays pinned under the top bar.

**Status: Building.** Tracker item JC-MOBILE-2. Source: John mobile video Nov 23 2026 3:34 PM ET, confirmed Nov 23 5:04 PM ET.

**What's built**

- On viewports 860px and narrower, the order header uses `position: static` so it scrolls away normally.
- On a computer the header stays sticky under the top bar.

**What's missing**

- Not on TEST yet. No database file.

**Links**

- Spec: [docs/specs/file-sidebar.md](docs/specs/file-sidebar.md).
- Related: [Mobile This File menu (JC-MOBILE-1)](#mobile-this-file-menu-jc-mobile-1).

**Decisions**

- The phone breakpoint stays 860px, the same one JC-MOBILE-1 uses.
- No database change.

---

## Title production numbers flow (Qualia scenario, QFLOW-1)

**How it should work.** A processor opens a file and enters the contract, the loan, the deposit, the agent fees, the payoffs, the fees and the tax proration once. Every figure then lands where Qualia puts it: the fee ledger, the Closing Disclosure summaries (K, L, M, N), cash to close, the ALTA statement and the balance check. One fixed purchase, entered by Claude on Qualia's own test file on Nov 15 2026, is the standard: price $100,000, loan $50,000, deposit $5,000, 1% listing commission, payoff $40,000, buyer fees $2,375, seller fees $700, county tax $3,650 a year with a July 1 settlement. Qualia's answers: cash to close $45,550.00, paid out to others $44,075.00, balanced. Outside connections (CPL, final policy, e-recording, bank accounts) are not part of this.

**Status: In progress.** QFLOW-1. John Coester, Nov 15 2026 (voice, then "test portal is ready" at 12:51 PM ET), assigned to Claude. Pull request: [PR 289](https://github.com/Johncoester/cla-portal-demo/pull/289). No database file. Not Live until this is merged and the steps below are checked on TEST.

**What's built**

- The same purchase was entered on TEST as file MD-26-97379 (Nov 15 2026). Price, loan, deposit, the 1% commission from Place Order, the payoff and the fees all reached the fee ledger, the CD summaries, the payment summary and the balance check with the same figures as Qualia.
- Fix: on TEST, Taxes & Prorations said "Set the settlement (closing) date on the order first" on a file that had one, so no proration could be added. The hosted Accounting read left the settlement date out. It now sends it, the same as the demo portal.
- Fix: on TEST, the ALTA statement and the Closing Disclosure showed a dash for the buyer, the seller and the real estate brokers. Staff open Accounting from the light file header, which has no people. The two statements now read the people on the file, typed people included. The CD names each brokerage with its agent as the contact.
- Excess deposit ([PR 290](https://github.com/Johncoester/cla-portal-demo/pull/290), Nov 15 2026, built by Claude, not merged yet). When someone other than CLA holds the deposit and has already paid it to the seller, the processor types that amount under Accounting, Contract figures, Earnest money, in "Deposit already paid to the seller". It shows as Excess Deposit on CD line N.01, on the ALTA and on the fee ledger, comes off the seller's proceeds, and is not counted as money CLA receives. The buyer still gets credit for the whole deposit. On the Qualia file this makes seller proceeds $51,475.00, the same as Qualia. It is saved with "EMD held by" on the order, so no database file is needed. It cannot be more than the deposit.
- A test (`test/test-qualia-scenario.js`) enters the purchase the way a processor does and checks every figure against Qualia's. It runs with the other tests on every pull request.

- Loan page (QFLOW-3, Nov 19 2026, built by Claude, [PR 379](https://github.com/Johncoester/cla-portal-demo/pull/379), merged 54847d76 Nov 21 2026 2:18 PM ET, Live; no database file). On TEST the Closing Disclosure's page 1 showed dashes for loan term, product, loan type and interest rate. The only place to type them was the long "CD details & escrow" form, and "Loan" in the file menu opened Title's loan check. General > Loan now opens a short Loan page: the order's loan amount and lender on top, then loan ID, type, purpose, product, term, MIC, interest rate, monthly payment and the "can it change" answers. They are the same saved values the Closing Disclosure prints, and saving them keeps everything else on CD details. Title's Loan check is still a step inside the Title tab. No database file.

**What's still missing**

- The Title tab's Schedule A, Requirements and Policy info start blank. Qualia fills the proposed insured, the commitment number, the policy amounts and the standard requirements from the file.
- The printed CD numbers its summary lines in order (K.02, N.01, N.02). The Charges pages and the real form keep fixed numbers (K.03, N.02, N.04).
- The payoff line reads "Payoff of First Mortgage Loan". Qualia adds the lender's name.
- Taxes & Prorations starts on a 365-day year with the settlement day charged to the seller. This file matched Qualia's $1,825.00 on a 360-day year with the settlement day charged to the buyer. Which one CLA uses is John's or Caroline's call.
- The Funding page's "balanced" check on TEST adds up the typed fees only. It does not yet read the sale price, deposit, loan or excess deposit from the order the way the Accounting pages do.
- On the Charges pages the cursor leaves the table after each cell is saved, and every Accounting page is headed "Contract figures".

**Links**

- Notes on how Qualia moves each figure: project file `claude/qualia-walkthrough-notes.md`.
- Related pull requests: [PR 237](https://github.com/Johncoester/cla-portal-demo/pull/237) (agent fees post to Accounting), QF-1 (cash to close from the order).

**Decisions**

- John, Nov 15 2026: checklists come later. First make the numbers flow through every module so a file can reach a finished CD, ALTA and balanced ledger. Claude builds this; Grok stays on the Connect feedback.
- The Qualia figures above are the standard. A change that moves any of them has to say why.

---

## Prorations on the Closing Disclosure (FF-098)

**How it should work.** A processor enters property taxes, ground rent, HOA dues, or another proration once, on Taxes & Prorations. When the calculation is finished, that amount is on the fee ledger, the settlement statement, and the Closing Disclosure. An item the seller already paid is a charge to the buyer and a credit to the seller, under Adjustments for Items Paid by Seller in Advance (K and M). An unpaid item is a credit to the buyer and a charge to the seller (L and N). City/town taxes, county taxes, and assessments use those named lines. Ground rent, HOA, and anything else use the next line in the same section. The line shows the dates the adjustment covers. Tax prorations use a 365-day year, and the buyer pays for the settlement day, unless someone changes that on the file. HOA and ground rent follow the same rule.

**Status: In progress.** FF-098. Francis Santos, Nov 17 2026, 2:49 PM ET (Gmail msg 1a1eb0eb7ee40f0c, subject "Proration Amount"), as Processor 2 on TEST. Pull request: [PR 330](https://github.com/Johncoester/cla-portal-demo/pull/330). Not Live. No database file.

**What's built**

- A finished proration is saved to the ledger as soon as the amount can be calculated, and again when it is changed. It is logged.
- Paid-in-advance items show on K and M. Unpaid items show on L and N. The Charges screens and Closing Disclosure page 3 use the same lines.
- County or property tax uses the County Taxes line. City/town tax uses the City/Town Taxes line. Assessments use the Assessments line. Ground rent and HOA use the next open line in that section, with the date range on the line.
- The worked example (July 1, 2026, a $3,650.00 bill, 365-day year, buyer pays the settlement day) is $1,840.00 when the seller already paid it and $1,810.00 when it is unpaid. Ground rent of $365.00 a year is $184.00. HOA of $100.00 a month on July 15 is $55.89. Charging the settlement day to the seller on that tax bill changes $1,840.00 to $1,830.00 and the file keeps that choice.
- A property-tax escrow deposit (Closing Disclosure section G) stays in closing costs. It is not also posted as a proration.

**What's still missing**

- Not checked on TEST yet. Not Live.

**Links**

- Spec: [docs/specs/proration-cd.md](docs/specs/proration-cd.md)
- Source: Francis Santos, Nov 17 2026, 2:49 PM ET, Gmail msg 1a1eb0eb7ee40f0c. Uses the PRORATE-1 defaults (tracker row 322).

**Decisions**

- The $3,568 property-tax line Francis saved on MD-26-97407 is the escrow deposit in section G. It belongs in closing costs (K.03), not on the proration lines. The proration is a separate entry.
- No database change. The proration is already stored on the fee ledger.

---

## Buyer and seller invites and sign-in

**How it should work.** Staff invite a buyer or seller from a file. The person opens the invite email, sets a password once and lands in the portal. If they forget the password, Forgot password emails them a reset link that opens the TEST portal.

**Status: Partial.**

**What's built**

- Buyer, seller and agent invites from a file's Contacts tab, with an automatic invite email ([PR 95](https://github.com/Johncoester/cla-portal-demo/pull/95), [PR 140](https://github.com/Johncoester/cla-portal-demo/pull/140)).
- FF-073a (Janine's buyer recordings, Nov 12): accepting an invite twice (double-click or a second tab) can no longer delete the login. Only a login made in that same request that never became a portal user is cleaned up.
- FF-073b: the Forgot password email's link opens the portal the person is using (testportal.clatitle.com on TEST), not the old GitHub address.
- FF-073c / MF-055 point 4 (John, Nov 14 2026, t1667u): a still-open invite opens the registration form. An invite that was already used, or an email that already has a portal login, goes straight to Sign in (`#/login`) with that email filled in. There is no "already used" page and no error. If that browser is already signed in, the person lands on their home instead (Open Orders for a buyer or seller, the dashboard for staff and agents) because the sign-in page already sends a signed-in person home. A bad, expired or revoked link still explains what is wrong. ([PR 264](https://github.com/Johncoester/cla-portal-demo/pull/264))
- FF-073d / MF-055 point 3: the invite email names the property address (subject and a welcome line with the person's name and role) so the buyer can tell which file it is for. Invites still come from testportal@clatitle.com.
- FF-073e / MF-055 point 2: changing a buyer, seller or agent email on a file automatically sends a new invite to the new address, matching their role, from testportal@clatitle.com (John, 1:30 PM ET Nov 13).
- FF-055 / MF-048 (Francis, Nov 11; John, Nov 13): Share Files to someone on the file who has no portal login yet. For CLA staff the To list marks that person "no portal login yet; will be invited". On Send the portal emails them the usual invite and holds the message and the files; the conversation shows them as "invited, not signed in yet". When they set up their login, the conversation is waiting for them, unread. Before this, Share Files to that person always failed with "Pick at least one recipient on this order". Needs the database change 20261119030000_share_invited_hold on TEST; until it is applied, picking that person gives a plain message instead. Not Live until then. ([PR 251](https://github.com/Johncoester/cla-portal-demo/pull/251))

**What's still missing**

- The TEST Auth "Redirect URLs" list must include https://testportal.clatitle.com/ for the reset link to land there; if it doesn't, Auth falls back to its Site URL. John checks that setting.
- The TEST Auth "Invite user" template must be updated once to the version in supabase/templates/ (subject and body) so the received email shows the property address already being sent with each invite. Until that paste, the portal still sends the address in Auth metadata, but the current Nov 9 template does not print it.
- MF-055 points 1 and 5 (password reset email, saved password / invalid login) are covered by FF-073b and the LOGIN-1 / LOGIN-2 items, not this change.
- The database file for the automatic email-change invite is in this pull request and has a rollback. It is not applied on TEST until after merge (rule 4).

**Links**

- Spec: none yet.
- Related pull requests: [PR 95](https://github.com/Johncoester/cla-portal-demo/pull/95), [PR 140](https://github.com/Johncoester/cla-portal-demo/pull/140), [PR 219](https://github.com/Johncoester/cla-portal-demo/pull/219) (FF-073a), [PR 220](https://github.com/Johncoester/cla-portal-demo/pull/220) (FF-073b), [PR 251](https://github.com/Johncoester/cla-portal-demo/pull/251) (FF-055 / MF-048), [PR 254](https://github.com/Johncoester/cla-portal-demo/pull/254) (FF-073c/d/e and MF-055 points 2-4), [PR 264](https://github.com/Johncoester/cla-portal-demo/pull/264) (used invite goes straight to Sign in).

**Decisions**

- accept-invite never deletes an existing or just-claimed login (John, Nov 12, 6:09 PM ET).
- The reset link uses the current portal address; the Auth redirect list is John's setting, not changed by a pull request.
- Janine confirmed FF-073c/d/e on Nov 13 at 10:43 AM ET (YES to John's 9:08 AM list). John decided at 1:30 PM ET Nov 13 that a new invite is sent automatically when a buyer, seller or agent email changes (not a Resend button).
- John, Nov 14 2026 (t1667u): opening a used invite goes straight to Sign in. The Nov 13 "already used" message page is retired. The sign-in page still fills in the invited email. A person who is already signed in is sent to their home by the existing sign-in rule, without checking that the signed-in email matches the invite. Invalid, expired and revoked links still stay on the explanation page.
- TEST-FIX-1 (John, Nov 17 2026): the demo pending invite and the demo expired invite are dated from today, 7 days ahead and 1 day ago. A fixed calendar date was going stale, and the test then treated a still-pending invite as expired. What the test checks did not change.
- Sharing with someone who has no portal login invites them and holds the files until they sign in (John, Nov 13, by voice: option B). Only a buyer, seller, buyer agent or listing agent on the file can be invited this way. Wire instructions are never held. Someone who already has a pending invite is not emailed a second link.

---

## Demo invite dates stay ahead of today (TEST-FIX-1)

**How it should work.** The sample pending invite stays pending, and the sample expired invite stays expired, on any day the tests run. A calendar date printed in the fixture must not decide that.

**Status: In review.** Tracker item TEST-FIX-1. John Coester, Nov 17 2026. Pull request: [PR 318](https://github.com/Johncoester/cla-portal-demo/pull/318). Not Live. No database file. Nothing on testportal.clatitle.com changes, because TEST reads invites from the database, not from this sample list.

**What's built**

- Lena's sample invite (the pending one the sign-in test opens) expires 7 days from the moment the sample data is built.
- Evan's sample invite (the expired one) expired 1 day before that moment. The page still says the link expired and still offers sign in.
- Eli's sample HR invite stays pending the same way, and Ezra's sample HR invite stays expired the same way. Eli's old date was 17 November 2026 at 13:00 UTC, which had already passed.
- Two email samples that carried an expiry inside the next 30 days (23 November 2026 and 20 November 2026) now use 7 days from today. Those samples are only text. The checks on the subject, the welcome line, and "not sent" are unchanged.

**What's still missing**

- Not merged. Not applied anywhere, and there is nothing to apply: no database file.
- A browser that already saved the old demo list keeps that old list until its saved demo data is cleared. A fresh visit builds the new dates.

**Links**

- Spec: [docs/specs/test-fix-1.md](docs/specs/test-fix-1.md)
- Pull request: [PR 318](https://github.com/Johncoester/cla-portal-demo/pull/318)
- Source: John Coester, Nov 17 2026. Tracker item TEST-FIX-1. No video.

**Decisions**

- The date went stale. The behavior under test is unchanged: a pending invite still opens the setup form, and an expired invite still explains itself. Rule 5.
- Accepted sample invites keep their old dates. Those rows are already accepted, so the expiry date does not change what the person sees.
- Closing dates, task due dates, and the sample payoff good-through date (27 November 2026) stay as written. They are not an invite expiry, and the payoff's interest amount was figured for that fixed period.
- No SQL was applied. No secrets. The shell cache stamp stays 202611242010. The two sample-data files moved to 202611242100 so a cached copy of the old list is not reused.

---

## File page fixes from Janine's Nov 12 video

**How it should work.** On a file, the bell, Messages, Closing appointment, tasks, Documents and Activity behave the way Janine and Francis described in the Nov 12 "Processor and Seller Screens" video and Francis's confirm-back (Nov 12, 6:14 PM ET).

**Status: Partial.**

**What's built**

- FF-071b (#22): the Activity tab's filters (type, person, date, words) work, and each row shows who did it.
- FF-064/065 (#5, first part): clicking a bell notification closes the menu and opens the item, for sellers and processors.
- FF-070 (#18 to #20): the Messages badge clears when a conversation is opened, messages show the sender's name and role (not "Participant"), and the reply box is large and grows as you type. Names and roles load in about 4 ms even on a file with 200 conversations (was about 230 ms).
- FF-063 (closing appointment): when the processor confirms one proposed time, the other proposed times on that file are marked declined, so no one sees leftover proposals.
- FF-069d (#16, #17): a finished task opens read-only for buyers, sellers and agents (no Save or Complete buttons), and its status reads "Done".
- Walkthrough fix for FF-069d (Nov 13): every walkthrough run starts by putting the test buyer's and test seller's finished tasks on the test file MD-26-99001 back to To do (and again right before each buyer task test), because a Done task is now read-only. A scheduled run that skips the tests now shows as cancelled, not as a pass. No change to what the team sees. Decided but not built (waiting for Francis to confirm, rule 1): buyers and sellers get an Edit button on a finished task.
- FF-063c (#3): when the processor sets the closing at a mobile notary, they enter the notary's street, city, state and ZIP, and the closing shows "Mobile notary at <address>".
- FF-066 (#6): the seller proceeds acknowledgment (with the $5,000 wire note and a required checkbox) is on How you want your proceeds, not Personal information. Forms already started keep their answers. MF-095 later removes that wire sentence from the current seller proceeds form. Copies that already have answers keep the version they started.
- FF-067 (#7): the seller's Outstanding Mortgage Information takes the full loan number (up to 30 letters, digits or dashes); several mortgages save without being cut off.
- FF-068 (#8, #9, #11, #12): EIN/Tax ID for entities; the Social Security number is visible while typed with automatic dashes and masked after save (person and spouse); sellers read "Is the property your primary residence?"; "Where is the water meter?" is removed. Forms already started keep their answers.
- FF-069b (#14): mortgage and spouse phone numbers must be exactly 10 digits (shown as xxx-xxx-xxxx) before the form saves.
- FF-071a (#21): the Documents table uses the full page width (long names wrap) and opens newest first.
- Documents fix (Nov 13): a file with more than 1,000 documents now always shows its newest ones, including one just uploaded. Before this, the list could leave them out. Found by the walkthrough, whose test file has about 1,300 test uploads.
- Walkthrough cleanup (Nov 13): after each run, the test conversations and test orders the walkthrough created are actually deleted again. Until now they piled up on TEST (451 conversations and 95 orders) because the cleanup deleted them in the wrong order (and, after that fix, because two of its deletes asked the database for a column those tables don't have). No change to what the team sees.
- Walkthrough recordings (Nov 13): when a walkthrough test fails, the step-by-step recording it saves no longer contains the test accounts' email addresses or passwords. Recording stops while a test signs in, so neither the typed values nor the sign-in request is in it. No change to what the team sees.
- Walkthrough email test (Nov 13): the test no longer has its own list of inboxes it may email. It now sends its file email to every address on the test file MD-26-99001 (plus the test inbox it reads), so it no longer stops when the team adds a real address to that file. The portal's own Live Test email check is unchanged. No change to what the team sees.
- Walkthrough Fill In check (Nov 13): the buyer Fill In test no longer uses the Lender information form for its Save progress check. That form, already filled in on the test file, finishes the task when saved (on purpose), so the test failed whenever it came first in the list. No change to what the team sees.
- TEST email to any address (Nov 13, John): the portal no longer refuses to email addresses outside a short test list. File emails, "Email sellers and agents" and portal invites now go to whatever address is on the file, because the team enters real information on TEST on purpose. The "CLA Portal Live Test only sends to test addresses" notes and the "not a test address" warning are gone. Live once the gmail-send function is deployed to TEST.
- FF-071c (#23): the file overview shows the Disbursement date: for a refinance, the 4th business day after closing (rescission rule: Saturdays count, Sundays and federal holidays don't); for a purchase, the closing date. The processor can type a different date in Edit order details; clearing it goes back to the automatic date.
- MF-045 (Matt, Nov 11, Documents notes): on a file's Documents tab the From column shows the name and role of whoever shared each document (for example "Pat Agent, Buyer's agent" or "Proc One, Processor"). On TEST it was blank. The search box and the From sort now work on it. A buyer or seller sees "CLA Title & Escrow" for documents another party uploaded. No database change ([PR 256](https://github.com/Johncoester/cla-portal-demo/pull/256)).
- FF-052 / MF-050 (Francis, Nov 11): Place Order, step 4 (Lender & Loan), has a Disbursement date with a calendar picker next to Closing date. Leave it blank for the automatic date. Edit order details already had the same field (FF-071c). No database change ([PR 255](https://github.com/Johncoester/cla-portal-demo/pull/255)).
- FF-072 / FF-054b (#24): in a file's email (To, Cc, Bcc), "Start a conversation" and Share files, the people offered are only that file's parties and the CLA staff on it; the browser's saved-address suggestions are off for those boxes. Any address can still be typed.
- FF-011b (street address lookup): on task forms with an address (for example the forwarding address or a mailed proceeds check), typing a full street line such as "12 Main St, Rockville, MD 20850" fills the empty City, State and ZIP boxes.

**What's still missing**

- On hold: #1, #2, #4, #5, #10, #13, #15, #16, spouse marital status, entity documents required, phone and email icons with no app.
- Citizenship is a dropdown again (MF-073), after Janine agreed on Nov 25 2026 to Matt's four options. JN-CITIZEN-1 (typed line, PR 334) is superseded and stays merged. See Citizenship dropdown (MF-073).

**Links**

- Spec: none yet. Source: Janine's video Nov 12 2:57 PM ET; Francis Feedback tickets FF-063 to FF-072.
- Related pull requests: [PR 221](https://github.com/Johncoester/cla-portal-demo/pull/221) (FF-071b), [PR 222](https://github.com/Johncoester/cla-portal-demo/pull/222) (FF-064/065), [PR 223](https://github.com/Johncoester/cla-portal-demo/pull/223) (FF-070), [PR 224](https://github.com/Johncoester/cla-portal-demo/pull/224) (FF-063), [PR 226](https://github.com/Johncoester/cla-portal-demo/pull/226) (FF-070b speed fix), [PR 228](https://github.com/Johncoester/cla-portal-demo/pull/228) (FF-069d), [PR 229](https://github.com/Johncoester/cla-portal-demo/pull/229) (FF-063c), [PR 230](https://github.com/Johncoester/cla-portal-demo/pull/230) (FF-066), [PR 231](https://github.com/Johncoester/cla-portal-demo/pull/231) (FF-067), [PR 232](https://github.com/Johncoester/cla-portal-demo/pull/232) (FF-068), [PR 233](https://github.com/Johncoester/cla-portal-demo/pull/233) (FF-069b), [PR 234](https://github.com/Johncoester/cla-portal-demo/pull/234) (FF-071a), [PR 239](https://github.com/Johncoester/cla-portal-demo/pull/239) (FF-071c), [PR 240](https://github.com/Johncoester/cla-portal-demo/pull/240) (FF-072/FF-054b), [PR 241](https://github.com/Johncoester/cla-portal-demo/pull/241) (FF-011b), walkthrough fix for FF-069d ([PR 242](https://github.com/Johncoester/cla-portal-demo/pull/242)), Documents newest-first fix ([PR 244](https://github.com/Johncoester/cla-portal-demo/pull/244)), walkthrough cleanup order ([PR 245](https://github.com/Johncoester/cla-portal-demo/pull/245)), walkthrough recordings without passwords ([PR 246](https://github.com/Johncoester/cla-portal-demo/pull/246)), walkthrough email test without its own inbox list ([PR 247](https://github.com/Johncoester/cla-portal-demo/pull/247)), sign-in request kept out of walkthrough recordings ([PR 248](https://github.com/Johncoester/cla-portal-demo/pull/248)), walkthrough cleanup column fix ([PR 249](https://github.com/Johncoester/cla-portal-demo/pull/249)), walkthrough Fill In check ([PR 250](https://github.com/Johncoester/cla-portal-demo/pull/250)), TEST email to any address (this change).

**Decisions**

- John approved fixing the bugs without waiting (Nov 12, 6:08 PM ET); Francis confirmed the rest on Nov 12, 6:14 PM ET.

---

## Pre-Processor designation and order role (FF-117)

**How it should work.** On an employee profile, Work information, Designation includes Pre-Processor. Choosing it gives that person the Preprocessor portal role. On an order, staff assign a Preprocessor the same way they assign a Processor (Place Order, Edit order details, and the File Overview row). The order stores both. A file can have a Processor and a Preprocessor at the same time. Buyers, sellers, agents, transaction coordinators, and sales see the Preprocessor only where they already see the Processor.

**Status: In progress.** Tracker row 520. Francis Santos, Gmail 1a22e3ad93af96d3 (3:52 PM ET Nov 30 2026), confirmed Gmail 1a22e6b74a570a23 (4:45 PM ET Nov 30). Pull request: [PR 488](https://github.com/Johncoester/cla-portal-demo/pull/488). Not Live until `supabase/migrations/20261131480000_ff117_pre_processor_designation.sql` is applied on TEST. This pull request does not apply it and does not change Ellen Ahern's login.

**What's built**

- Designation Pre-Processor, mapped to the Preprocessor portal role. The older name Preprocessor still maps the same way.
- File Overview row with Choose pre-processor / Change pre-processor, saved on the order. The Processor on that order is left as it is.
- Staff Orders filter for Preprocessor, using the orders already on the page.
- Buyers and sellers see an assigned Preprocessor in the same CLA Title list where they see the Processor.

**What's still missing**

- Not applied on TEST and not checked there. Do not mark Live before that.
- No warning badge for a file that simply has no Preprocessor.

**Links**

- Spec: [docs/specs/ff-117-pre-processor.md](docs/specs/ff-117-pre-processor.md)
- Database file: `supabase/migrations/20261131480000_ff117_pre_processor_designation.sql`
- Rollback: `supabase/rollbacks/20261131480000_ff117_pre_processor_designation.sql`

**Decisions**

- The designation words are Pre-Processor. The order role stays Preprocessor, which is the word already on Closing Team and Edit order details.
- Ellen is not reassigned by the database file. Francis sets the designation herself on TEST.
- Rule 27: the database file changes which portal role that designation gives. It does not add a new visibility policy. `preprocessor_user_id` stays on the same order update as `processor_id`.

## Preprocessor dropdown (MF-065)

**How it should work.** On Place Order and on Edit order details, the Preprocessor dropdown lists every active staff login that has the Preprocessor role, shown as "Name (Preprocessor) — email", with (none) first. It is not a fixed list of names. When an Admin gives another login the Preprocessor role (under Users, or from the HR designation), that person appears after **Refresh list**, and Refresh keeps everything else typed on the form. If nobody has the role yet, a hint says how to add someone. A person already on the file stays selectable even after they lose the role, and saving the order without changing the Preprocessor does not clear or reject them. Ellen Ahern stays a Transaction Coordinator. Matt (Nov 25 2026, 9:29 PM ET): many people will get the role, and any random names are fine for testing.

**Status: In progress.** No database change. TEST gets three clearly fake Preprocessors ("Test Preprocessor One" to "Three", @example.test, no login) from `supabase/scripts/mf-065-test-preprocessors.sql`, applied by hand once on TEST. Not Live until that script is applied.

**What's still missing (reported, not built here)**

- Any CLA Processor or Preprocessor can open any file: moved to **MF-075** below.
- Every action logged and the log cannot be erased: moved to **MF-076** below.

## Preprocessor on any file (MF-075)

**How it should work.** Matt, Nov 26: any active Processor or Preprocessor can open and work on any file, assigned or not, because people call out sick. Answer A: a Preprocessor can place an order without naming themselves as the file's Preprocessor.

**What changed.** Migration `20261131300000_mf075_preprocessor_any_file.sql` swaps the "assigned to me" check in the Preprocessor branch of `private.can_access_deal`, `private.can_run_deal`, `private.reader_can_deal`, `private.document_readable` and `private.readable_document_ids` for the demo gate (`deals.is_demo is not distinct from` the viewer's `is_demo`), and drops the "must name yourself" part of the `deals_insert` policy. It does this by an exact text replace on the live function body, and stops if the body is not what it expects. Demo mode (`mock-adapter.js`) lets a Preprocessor see every file. Rollback: `supabase/rollbacks/20261131300000_mf075_preprocessor_any_file.sql`.

**Not changed.** Sales Person, Sales Team, TC, agents and clients keep the same access. A demo Preprocessor still only reaches demo files and a real one only real files. Limits that never depended on assignment stay as they are: a Preprocessor still cannot add or edit Contacts or add order notes (those were Processor-only before MF-075 too).

**Status: Live on TEST** (merged e495801f, applied as 20261126143715, Nov 26). Waiting on Matt's test.

**Follow-up (non-blocking, CRM Bot review of PR 462).** `document_readable` and `readable_document_ids` now do a profile lookup per document row for the Preprocessor demo check. Fold `is_demo` into their `me` step instead. See also DEMO-DOC-READ under MF-076.

## Permanent action log (MF-076)

**How it should work.** Matt, Nov 26: every action by every party is logged, including messages sent and documents viewed, and nobody can edit or delete entries in the activity log or the wire log. Answer B: "for now, no one can modify logs", so there is no admin exception.

**What changed.** Migration `20261131310000_mf076_permanent_logs.sql`:
- `activity_log` and `wire_audit_log` get triggers that refuse every UPDATE, DELETE and TRUNCATE, for every role (signed-in users, the service key and the database owner). UPDATE, DELETE and TRUNCATE are also revoked from anon, authenticated and service_role.
- The wire log's staff update rule (`wire_update`) is removed. The app only ever adds wire audit rows.
- Each message sent is logged as `message.posted` on its conversation, without the message text.
- Each document open or download is logged as `document.viewed` through `public.log_document_view`. It only logs documents the person can read **and** that are in their demo scope (the same rule as the documents `demo_scope` policy), and "not found" and "not allowed" give the same error. A repeat open by the same person within 60 seconds is logged once. The hosted app calls it before the download, and the file does not open if the log write fails; the message says the open could not be recorded.
- Who can read the log is unchanged. Staff see entries only for documents and conversations they can open, and parties never see who viewed what.
Rollback: `supabase/rollbacks/20261131310000_mf076_permanent_logs.sql` (it deletes no log rows).

**Limits.** Someone with owner access in the Supabase dashboard could still drop or switch off a trigger. No portal login or API key can. Opens done while a Super admin is in "View as" are not logged, because View as is read-only.

**Follow-up DEMO-DOC-READ.** `private.document_readable` has no demo check for Processor, Sales Team, Transaction Coordinator or admin, so a demo Processor can read real documents (4602 of 4602 on TEST). MF-076 closes this only for `log_document_view`. Fix `document_readable` and `readable_document_ids` for staff in their own item (with the MF-075 `is_demo` fold-in).

**Status: In review** (CRM Bot re-review, then TEST apply).

## Task colors (MF-078)

**How it should work.** Matt, Nov 27 2026 (Gmail 1a21e27a512122fe): on the file's Tasks tab and the Task Grid, an open task (to do, started, or blocked) turns red when the file's settlement / closing date is 7 days away or less, including today and a date already past. It turns orange when it is 7 or more days past its own due date. If both apply, red shows. A task that is only 1–6 days past due, with settlement more than 7 days out, keeps its normal status color. Done and cancelled tasks never get red or orange. "To do" has its own stand-out status color, distinct from started.

**What changed.** No database file. The old rule that turned a row red as soon as it passed its own due date is removed. The Tasks tab uses `is-due-soon` (red) and `is-past-due` (orange). The Task Grid uses a red X for due soon and an orange X for 7+ days past due. Shared helpers live in `js/data/task-urgency.js`.

**Status: In review.** Frontend only; no CRM Bot rule 27 review. Merge when the four checks are green and the branch is up to date with main, then verify stamp `202611314500` on TEST and mark Live.

**Replaced by MF-166** (Matt, Dec 17 2026): overdue is now a filled red box based on the task's own due date, and due soon is an orange X based on the task's own due date. See MF-166 above.

## Rename a document (MF-077)

**How it should work.** Matt, Nov 27 2026 (Gmail 1a21df0b0dc7c8f3): any CLA staff member who can open the file, including Sales Person and Sales Team, can rename a document in Documents & Files. The new name is what everyone on the file sees. The stored file stays the same. ID files (for example "Jane Smith ID Front") are not locked. If the new name adds or removes the word "wire", or "payoff" / "cash to close" (which change whether Buyer Agents can open the file), the portal shows a warning and asks them to confirm; it does not block the rename. The wire-instructions flag follows the name. A name is rejected if it is over 200 characters, includes control characters, or is not an allowed upload type (the current extension is kept when the new name has none). Each rename is written in the activity log as `document.renamed` (old name, new name, who, when, and when a wire mark is added or removed or a buyer-agent block is lifted). Agents and clients cannot rename.

**What changed.** Migration `20261131320000_mf077_document_rename.sql`:
- `private.documents_immutable()` still blocks changes to the stored file (`storage_path`, `deal_id`, `uploaded_by`, `size_bytes`). It now allows a name change only for CLA staff (`private.is_staffish`) who can open the file (`private.can_access_deal`), who are not in View as, and only for a document on a file in their demo scope.
- This file does not change `documents_update` or any column UPDATE grant. On TEST, signed-in users have column UPDATE only on `description`, `doc_type`, `folder_id`, `visibility` and `wire_instructions`. A direct UPDATE of `name` is refused by privilege. The only rename path is `public.rename_document` (SECURITY DEFINER); the trigger is the backstop for other definer paths.
- `public.rename_document` validates the new name the way uploads are validated (`private.upload_ext_ok`, or keeps the current extension when the new name has none), rejects control characters, and rejects names over 200 characters instead of truncating them.
- `private.trg_doc_wire()` still marks a file whose name is wire instructions, and now unmarks it when a rename removes that kind of name.
- An after-update trigger writes `document.renamed` through `private.log_activity`, including when a rename adds or removes the wire mark or lifts `buyer_agent_blocked`.
- The app calls `public.rename_document(uuid, text)` (signed-in users only).
Rollback: `supabase/rollbacks/20261131320000_mf077_document_rename.sql` (it deletes no log rows).

**Status: In review.** Needs CRM Bot rule 27 review (guard change) before merge, then the database file applied once on TEST.

## Unread file email, per message (MF-079)

**How it should work.** Matt, Nov 27 2026 (Gmail 1a21df0b0dc7c8f3): a message stays unread until that person opens that specific message. Opening the Email tab no longer marks every message on the file as read. Unread rows have a slight color change so they are easy to tell apart. The Open Orders bell (MF-001) and the Email tab count (MF-002) use this per-person, per-message state.

**What changed.** Migration `20261131420000_mf079_email_message_reads.sql` adds `deal_email_message_reads` (one row per person per message). Signed-in users have SELECT only, with an own-row policy; they cannot INSERT or UPDATE the table directly. Writes go only through `public.mark_deal_email_read` (SECURITY DEFINER), which checks the email belongs to the deal and the caller can already see it, so a demo login cannot mark a real email. The older file-level cursor in `deal_email_reads` is kept so mail already marked read by opening the tab stays read. `open_order_mail` and `deal_email_unread_counts` skip a message that has a per-message read row. The app marks a message read when the person clicks Show message, on the Email tab and in Messages.
Rollback: `supabase/rollbacks/20261131420000_mf079_email_message_reads.sql`.

**Status: In review.** Needs CRM Bot rule 27 review (new table and RLS, plus the mark-read function) before merge, then the database file applied once on TEST.

## Buyer landing page on a phone (MF-069)

**How it should work.** Matt, Nov 25 (confirmed): after first login the buyer's landing page is mobile friendly, it is easy to pick the file, and it is clear which tasks are required.

**What changed.** A buyer or seller whose login only has client files lands on Open Orders as before. That page now starts with one big card per file: address and file number (the tap target that opens the file), their role, the stage and the closing date, then "Needed from you (n)" listing each open task of theirs by title with its due date (overdue ones are marked) and a direct link to its form. Files that need something from them come first. On a phone (860 px and narrower) the eight-column table is hidden and the cards are one per row with 44 px tap targets; on a computer the table stays below the cards. Staff, agents and coordinators see the same Open Orders table as before. No database change: it uses the tasks the page already loads (`my_task_list`).

**Judgment call.** There is no "required" flag on a task. Every open task assigned to the client is shown as needed from them. A done task, or a task that is not theirs, is not listed.

**Not built.** A phone version for agents or staff; the table's search and filters on a phone.

**Status: In review.** Needs Matt's look at a phone-sized window on TEST.

## Citizenship dropdown (MF-073)

**How it should work.** On Personal information, for a buyer and for a seller, Citizenship is a dropdown: U.S. Citizen, U.S. National, Lawful Permanent Resident, and Non-Citizen Authorized to Work. The spouse section uses the same list. An answer already typed still shows and can be saved again until someone picks a new option or clears the field. Blank is allowed.

**Status: In progress.** Not Live until `supabase/migrations/20261131250000_citizenship_dropdown.sql` is applied on TEST. This pull request does not apply it. This supersedes JN-CITIZEN-1; PR 334 stays merged and its file is not edited.

- Spec: [docs/specs/mf-073-citizenship-dropdown.md](docs/specs/mf-073-citizenship-dropdown.md)

## Citizenship on one line (JN-CITIZEN-1)

**How it should work.** On Personal information, for a buyer and for a seller, Citizenship is one line the person types. The same line is used for a spouse. An answer already saved, including "US Citizen" and "U.S. Citizen", still shows and can be saved again. A person can also type something that was not in the old list, such as "Born in Canada". Leaving it blank is allowed.

**Status: Superseded by MF-073.** The free-text change (PR 334) is already merged and stays merged. Citizenship is a dropdown again; leftover typed answers stay until edited.

**What's built**

- Buyer and seller Personal information, and the spouse section, ask for Citizenship on a single line. The old dropdown (U.S. Citizen, Permanent Resident, Non-Resident Alien, Other) is gone from the form definition.
- A saved answer stays on the same task and in the same spouse column. The column was already plain text. TEST has no check and no enum on it, so the column is not replaced.
- The database file changes the question on the existing Personal information templates from a dropdown back to a line, and drops a citizenship check only if one is present. The rollback puts the dropdown back and does not change the column.

**What's still missing**

- Not on TEST until the database file is applied. Until then, Personal information on TEST still shows the dropdown, because that question is stored with the template. The spouse line on TEST is already a text box.

**Links**

- Spec: [docs/specs/citizenship-free-text.md](docs/specs/citizenship-free-text.md)
- Source: Janine's email reply, Nov 17 2026, relayed via Francis Feedback. Tracker item JN-CITIZEN-1.
- Related pull request: [PR 334](https://github.com/Johncoester/cla-portal-demo/pull/334).

**Decisions**

- Keep `spouse_info.citizenship` and the answer stored on the task. Do not add a new column.
- The earlier dropdown file (`20261112060400_citizenship_and_agent_phone`) stays as history. The agent-card phone change in that file is not undone.

---

## Processor file overview cleanup (MF-054 / FF-074)

**How it should work.** On the processor File Overview, the only sections that stay are the light gray file box at the top (address, file number, settlement date), the Order Status milestone box, and Parties (with contact info), Notes, and everything below Notes. The buyer, seller and personal-detail boxes come off this screen. Closing date, time and how many days are left sit at the bottom of the Closing Date button in the left column, and the gray Closing Date box is gone from File Overview. The EMD box is gone too (that information is already in Order Status). This replaces MF-052 and MF-047.

**Status: Built (not Live yet).** The pull request is open. No database change. Mark Live after it is merged.

**What's built**

- Staff File Overview no longer shows the buyer/seller box, the EMD / Earnest & commissions box, or the gray Closing Date card.
- Order Status stays, with the disbursement date (FF-071c), open tasks, unread email, and Edit order details.
- Parties, Notes, Automation, Agent fees, and the sections under Notes stay. Source of business is shown with Parties.
- The left-column button shows the closing date, time and days remaining at the bottom. Client and agent overviews are unchanged. MF-056 renames that button to Scheduling Details; the date, time and days remaining stay.

**What's still missing**

- Nothing from the confirmed list. Signing method and closing location stay on the Closing Date tab (they were too long for the left-column button).

**Links**

- Spec: none yet. Source: Matt's Nov 12 Processor User-File Overview notes (Gmail 1a1d0725a93810ce) and his Nov 12 2:04 PM ET confirmation; FF-074 is the same request, re-forwarded Nov 13 8:52 AM ET. Tracker row 207 (MF-054); FF-074 is the duplicate row.
- Related pull requests: this change.

**Decisions**

- Matt confirmed the numbered list on Nov 12 at 2:04 PM ET. MF-054 supersedes MF-052 and MF-047. John waived rule 9 at 1:25 PM ET Nov 13 (t1618u) so this could be built while the walkthrough's remaining email failure was set aside. Agent fees stays on the overview because it is a separate live feature (AF-2), not one of the redundant boxes Matt asked to remove. On Nov 16, MF-056 renamed the Closing Date button to Scheduling Details. The date, time and days remaining stay on that button.

---

## Settlement office locations (FF-101d)

**How it should work.** When an agent or processor picks a CLA office for the settlement (Schedule the Settlement task, Scheduling Details, or the party scheduling link), the list is only the offices marked for settlements. That starts as Towson, Rockville and Bethesda. Rockville is the main office. Other offices stay in the offices table and on Admin > Offices, but are not offered for new settlement picks. A retired office never appears. A pending proposal that already uses another office still shows that office on the file.

**Status: In progress.** Tracker FF-101d. Francis Santos, Portal review Nov 18 2026 11 AM; John confirmed Nov 18 2026, 2:13 PM ET. Pull request: [PR 353](https://github.com/Johncoester/cla-portal-demo/pull/353). Database file `supabase/migrations/20261125300000_settlement_office_flag.sql` is not applied. Not Live.

**What's built**

- `public.offices.used_for_settlements` flag. Towson, Rockville and Bethesda are on; other offices stay off. Rows are not deleted.
- Settlement pickers and nearest-office default read only active offices with that flag. Existing file/proposal office names still show.
- Mock and hosted adapters follow the same rule. Cache stamp 202611246600.

**What's still missing**

- Not applied on TEST. Not checked on TEST yet.
- Admin UI to tick the flag is FF-102 (separate PR).

**Links**

- Spec: [docs/specs/settlement-office-locations.md](docs/specs/settlement-office-locations.md). Source: Francis's Nov 18 Gemini notes (Gmail 1a1ef9d3d862da08). Tracker FF-101d.
- Related: MF-010 (nearest office), MF-056 (Scheduling Details), FF-102 (Admin Offices flag UI).

**Decisions**

- Drive the picker from the offices table flag, not hard-coded names in the page (John, Nov 18).
- Notes' "Talson" / "Rockwell" mean Towson / Rockville.
- Do not apply the database file in this pull request.

---


## Admin Offices — Used for settlements (FF-102)

**How it should work.** On Admin > Offices, an Admin or Super admin can tick **Used for settlements** on an office. That is the only way staff turn the flag on or off after FF-101d seeds Towson, Rockville and Bethesda. The settlement pickers (Schedule the Settlement, Scheduling Details, party link) keep using FF-101d's filtered list; this change does not duplicate that picker.

**Status: In progress.** Tracker FF-102. John Coester via Francis Feedback, Nov 18 2026, 2:14 PM ET. Pull request: [PR 354](https://github.com/Johncoester/cla-portal-demo/pull/354). Rebased onto FF-101d (`cursor/ff-101d-settlement-offices-906a` / PR 353). Database file `supabase/migrations/20261125310000_office_used_for_settlements.sql` is not applied. Not Live.

**What's built**

- Admin > Offices checkbox and list chip for Used for settlements.
- `save_office` takes `p_used_for_settlements` (Admin / Super admin only). Direct insert/update/delete on `public.offices` revoked for portal roles; select stays.
- Reuses FF-101d picker code. No second column add or seed.
- Cache stamp 202611246700.

**What's still missing**

- Apply `20261125310000` on TEST after `20261125300000` (FF-101d).
- Not checked on TEST yet.

**Links**

- Spec: [docs/specs/admin-offices.md](docs/specs/admin-offices.md). Tracker FF-102.
- Related: FF-101d (settlement office flag + picker), MF-010 (nearest office).

**Decisions**

- Extend the existing Admin > Offices page; do not add a second offices screen (John / AGENTS.md).
- Column and seed stay in FF-101d; this PR only owns the Admin save path and write protection.
- Do not apply the database file in this pull request.

---

## Scheduling Details (MF-056 / FF-085)

**How it should work.** The file button that said Closing Date is **Scheduling Details**. The buyer's agent and the listing agent each have a task, "Schedule the Settlement for [property address]". They pick a settlement date (starting from the contract or addendum closing date), a CLA office (starting at the office nearest the property) or another address, a time from 9:00 AM to 6:00 PM, and notes. They can instead ask the buyer or the seller to schedule, which queues a link for that person and tells the agent. The seller can also choose remote online notarization on a computer. The choice shows on the Scheduling Details button. The processor sees the settlement agent name, a Settlement Agent Confirmed checkbox, and a separate notes button.

**Status: In review.** Tracker row 316 (MF-056). FF-085 is the same request. The database file is on TEST. Not marked Live here. The processor screen follow-up is MF-058.

**What's built**

- The file button says Scheduling Details. Staff and agents still see the closing date, time and days remaining, plus each side's date, time and place.
- Buyer's agent and listing agent tasks, with the ask-instead link, office list, other address, time, and notes. Seller side adds remote online notarization.
- A buyer or seller link (`#/schedule-party/...`) that does not need a sign-in. The link is queued in the outbox from testportal@clatitle.com. Nothing is emailed.
- Processor card: settlement agent name, Settlement Agent Confirmed, and Processor notes.
- Database file `supabase/migrations/20261124150000_scheduling_details.sql` and rollback. Applied on TEST.

**What's still missing**

- The older closing-date request (pick from a few time options) is still on the page under the new card.
- John's later change that locks the buyer's date to the file closing date. Not built.
- Not checked on TEST yet. Mark Live only after the database file is applied on TEST.

**Links**

- Spec: [docs/specs/scheduling-details.md](docs/specs/scheduling-details.md). Source: Matt Landsberg, email "Scheduling Feature", Nov 16 2026, 9:20 AM ET (Gmail 1a1e4bb28b3e5a7e). Tracker row 316 (MF-056). FF-085 is the duplicate on the same row.
- Related: MF-010 (nearest office), MF-011 (closer on the file), MF-054 (date on the button).

**Decisions**

- If the contract has no closing date, the settlement date is left blank and is required, unless the agent asks the buyer or seller to schedule.
- The settlement agent list is active staff whose role contains "Settlement Agent" or "Closer". No role matches that today, so the box is free text.
- This does not replace MF-011. The Closer field stays.
- Saving a side does not change the file closing date. The lock John asked for is held.

---

## Scheduling agent/notary (MF-058)

**How it should work.** On the processor Scheduling Details screen, each side has its own settlement agent/notary. The buyer side's details sit in a larger block under the buyer summary. The seller side's details sit inside the seller section. The label says settlement agent/notary. Phone and email are on each side, with Confirmed next to that person. Fields save on their own after the processor pauses, and the Save button for that person is gone. The signed-on date is not on this screen. Each side has a reminder that emails only the people on that side of the file, after the processor sees the list and chooses to send it.

**Status: In review.** Tracker row MF-058. Not applied to TEST. Not Live.

**What's built**

- Buyer settlement agent/notary in the larger lower part of the buyer section. Seller settlement agent/notary inside the seller section.
- Phone, email and Confirmed on each side. The words on the screen say settlement agent/notary. The database column names are unchanged.
- Autosave after a short pause, with Saved or a plain error. Typing is kept when a save fails.
- Signed-on date removed from this screen. A date already stored is left as it was.
- Send reminder on each side. Buyer side emails the buyers and the buyer's agent. Seller side emails the sellers and the listing agent. The processor sees the names and addresses from the file and must press Email these people. The message is queued in the outbox and sent through the same Gmail path as other portal email.
- Database file `supabase/migrations/20261124210000_scheduling_agent_notary.sql` and rollback. Not applied anywhere.

**What's still missing**

- Not checked on TEST until the new database file is applied. Do not mark Live before that.
- John's buyer closing-date lock is still held. This change does not write the file closing date.
- The Closing Disclosure and the client line that names CLA Title as the settlement agent are unchanged. Those name the company, not the person on this appointment.

**Links**

- Spec: [docs/specs/scheduling-agent-notary.md](docs/specs/scheduling-agent-notary.md). Source: Matt's Nov 17 Gemini notes, MF-058. Gmail 1a1e9eab7014ec5f. Matt confirmed Nov 17 2026, 10:30 AM ET.
- Builds on MF-056, [PR 302](https://github.com/Johncoester/cla-portal-demo/pull/302).

**Decisions**

- Confirmed is one checkbox on each side, next to that side's settlement agent/notary.
- Autosave replaces the Save button for those fields. Processor notes still use their own Save button.
- The reminder is email only. Addresses come from the file's parties. Nothing is typed into the program as a recipient.
- TEST's outbox cannot store a sent time, so the outbox row stays queued. The email itself goes out through Gmail send from the processor's connected mailbox.
- The file closing date is not written.

---

## Task grid party status (MF-053)

**How it should work.** On the Processor Task Grid, the columns are File No, Property and Closing Date, then Buyer, Seller, Buyer's Agent and Listing Agent. The individual task columns that used to continue to the right are not shown. A green check means every task for that party on the file is done. A red X means any of that party's tasks is overdue (past its due date and not completed). The cell is empty when that party's tasks are still open and not overdue, and blank when that party is not on the file.

**Status: In progress.** Tracker row MF-053. Pull request: [PR 303](https://github.com/Johncoester/cla-portal-demo/pull/303). No database change. Not Live until this is merged and checked on TEST.

**What's built**

- The Task Grid shows only File No, Property, Closing Date, Buyer, Seller, Buyer's Agent and Listing Agent. The task columns to the right are gone.
- The marks use the same green check and red X as before. An overdue task wins over completed tasks for that party. Cancelled tasks are ignored.
- An open task that is not overdue shows nothing. A party who is not on the file leaves the cell blank. A person on the file who has no tasks yet gets an empty cell, not a check.
- The columns sort the same way: overdue first, then open, then complete. A blank party cell stays last.
- Who is on the file comes from one read of the parties for the whole grid, together with the tasks the grid already loads. There is no extra read per file.
- Whether a party's tasks are done, overdue, or still open is decided in one helper, `partyTaskMark`. A task shared by more than one buyer or seller counts as done only when every copy is done. MF-057 can change that check in the same helper.

**What's still missing**

- Matt has not restated the exact column list since Nov 12. Confirm with him that the order is Buyer, Seller, Buyer's Agent, Listing Agent.
- The Modules page still describes the Task Grid as "tasks across the top."
- Not Live until this is merged and an Admin checks it on TEST. MF-057, the file-task checkbox for two buyers or two sellers, is a separate change.

**Links**

- Spec: [docs/specs/task-grid-party-status.md](docs/specs/task-grid-party-status.md)
- Source: Matt's Nov 11 Processor User-Task Grid notes (Gmail 1a1cc5d934e36305); confirmed by email Nov 12, 8:47 AM ET; FF-086 item 1, confirmed Nov 16, 10:45 AM ET. Tracker row MF-053.
- Related pull requests: [PR 266](https://github.com/Johncoester/cla-portal-demo/pull/266) added the four party columns and kept the task columns. [PR 303](https://github.com/Johncoester/cla-portal-demo/pull/303) drops the columns to the right. No database file.

**Decisions**

- Matt confirmed on Nov 12 at 8:47 AM ET: four columns (Buyer, Seller, Buyer's Agent, Listing Agent); open-but-not-overdue shows nothing; a missing party leaves the cell blank. File number, property and closing date stay.
- On Nov 16 at 10:45 AM ET Matt said yes to dropping everything to the right of the fields he specified. He did not restate which fields, or their order. This build uses the Nov 12 list and asks him to confirm the order.

---

## Party task completion (MF-057)

**How it should work.** Buyer and seller tasks are one copy per person. When a file has two or more buyers, or two or more sellers, that task counts as finished only after every person on that side has finished their own copy. Until then it stays open for staff, on the task list, on the Task Grid and in the dashboard file counts. The task shows how far along it is, such as "1 of 2 done", and names who still needs to finish. Each buyer or seller still sees and completes only their own copy. A file with one buyer or one seller works the same as it does today.

**Status: In progress.** Tracker row MF-057. Pull request: [PR 299](https://github.com/Johncoester/cla-portal-demo/pull/299). Not Live. The database file is not applied on TEST.

**What's built**

- Staff task lists, the file's task list, the Task Grid and the dashboard file counts wait until every buyer, or every seller, has finished that task.
- A task with two or more people on the side shows "1 of 2 done" (or N of M) and who still needs to finish.
- One person on the side is unchanged. Agents and staff tasks are unchanged. Each person still completes their own copy.

**What's still missing**

- Matt has not yet confirmed the "1 of 2 done" wording or that the names of who still need to finish are shown only to staff.
- Not Live until this is merged and the database file is applied on TEST.

**Links**

- Spec: [docs/specs/party-task-completion.md](docs/specs/party-task-completion.md)
- Source: Matt Landsberg's Gemini notes "Portal Feedback Nov 16", FF-086 item 2. Matt confirmed "Yes" on Nov 16 2026, 10:45 AM ET. Tracker row MF-057.
- Related pull requests: [PR 299](https://github.com/Johncoester/cla-portal-demo/pull/299). Database file `supabase/migrations/20261124100000_party_task_completion.sql` (not applied on TEST).

**Decisions**

- The progress line is the default answer to the open question: show "N of M done" and the names of who still need to finish. Staff see it. A buyer or seller still sees only their own copy as done or not done. Matt should confirm this.
- The rule lives in one helper (`js/data/party-task-completion.js`) so the Task Grid party columns (MF-053) can use the same definition of "complete".

---

## Any staff role on a file (ANYROLE-1)

**How it should work.** At the admin level, each login still has one account role. On a file, any active staff login (Super admin, Admin, Processor, Preprocessor, Sales Person, Sales Team or Transaction Coordinator) can be picked as the Processor, a salesperson, the Transaction Coordinator, or a party such as the buyer, seller, buyer agent, listing agent or lender. A staff login added as the buyer or seller can open that file in the portal. Demo and real logins stay in their own world. The CRM Owner field is unchanged.

**Status: In progress.** Tracker row ANYROLE-1 (Requests row 288). Pull request: [PR 258](https://github.com/Johncoester/cla-portal-demo/pull/258). It includes a database change that must be applied on TEST after this merges, before the item is marked Live.

**What's built**

- The Processor, salesperson and Transaction Coordinator lists include every active staff role in the same real or demo world. Edit order details labels the signed-in person with "(you)". Names with extra spaces, such as a trailing space in a first name, display as a normal name.
- A staff login can be added as a buyer, seller, agent, lender or other party from Place Order or File Contacts. If they do not already have a contact record, one is created and linked to their login so they can open the file.
- A Sales Person (or other staff who do not run orders) added as a buyer or seller sees that file in their portal in the buyer or seller view. Super admins, Admins and Processors keep the staff file view and still see themselves listed as a party.
- An outside user still cannot be added as CLA staff.

**What's still missing**

- The database change is not applied on TEST yet (it waits until this pull request merges). An Employee (HR-only) login is not offered on files, because that role has no order work.
- A Super admin who is also the buyer still sees the staff File Overview, not the buyer overview. They can open the file and are listed as the buyer.

**Links**

- Spec: none yet. Source: John, call + chat 3:07 PM ET Nov 13. Tracker row ANYROLE-1.
- Related pull requests: [PR 258](https://github.com/Johncoester/cla-portal-demo/pull/258).

**Decisions**

- John confirmed "add every role" and approved the recap in chat at 3:07 PM ET Nov 13 (t1637u, t1638u). Account roles stay the same at the admin level; only the file-level pickers open up.
- Nov 14: this pull request was brought up to date with main, including AF-7 (one place for commissions), FF-073 invites, MF-054 file overview, MF-045 Documents From, and FF-052 disbursement date. The database file stays `20261119150000_file_any_staff_roles.sql`. The later database files on main do not replace these functions.

---

## Type parties onto a file (FF-049 / MF-046)

**How it should work.** On Place Order, and when adding someone on a file's Parties list or Contacts, staff can type a buyer, seller, buyer's agent, listing agent, or lender. They do not have to pick an existing contact, and the portal does not create a login or send an invite. Email is checked when it is filled in, and it is not required. Picking someone already saved still works. For agents and the lender, the list shows companies and agents or loan officers, and a person and company can also be typed by hand.

**Status: In progress.** Not Live until this is on TEST and a processor has tried it there. No database file.

**What's built**

- Place Order buyer and seller rows take a name, email, and phone (and the entity fields that were already there). The search box remains for an existing contact. A typed name no longer stops on "pick a person from the list."
- Buyer's agent, listing agent, and lender: a list of saved companies and agents or loan officers, plus boxes to type a person and a company.
- The same entry is on the file's Parties buttons and on Contacts → Add contact.
- A typed person is stored as a contact with no portal login. Invite to portal is unchanged and is still a separate action. An existing contact that is picked is not rewritten. If the typed email already belongs to a contact, that contact is used (CONTACT-REUSE-1).

**What's still missing**

- Proof on TEST (testportal.clatitle.com) after this is merged. Not Live until then.

**Links**

- Spec: [docs/specs/file-parties.md](docs/specs/file-parties.md). Source: Francis, Nov 11 email via Matt's ticket; Francis confirmed option 3 on Nov 13, 2026, 9:14 AM ET. Tracker rows FF-049 and MF-046.
- Related pull requests: this change. No database file.

**Decisions**

- Francis chose option 3 on Nov 13 at 9:14 AM ET, with a list plus manual entry for agents and lenders. Typed people are saved as contacts so the file can show them and Invite to portal still works later. No login is created and no invite is sent. Who can see the file stays the same, because a contact with no login cannot open it.

---

## File processor on Parties and Contacts (PROC-1 / PROC-2)

**How it should work.** The Processor on a file is one person. Adding that person on the order's Contacts screen, with the role Processor, shows them on File Overview > Parties. Removing them from Contacts clears the Processor. Setting or clearing the Processor anywhere else (Edit order details, or Place Order, or the Processor row on File Overview) shows the same person on Contacts, or takes them off. Any active staff login can be the Processor. A contact with no portal login can still be listed on Contacts as Processor, and that listing is not the file's Processor. Only people who can already edit parties can change it from the row.

**Status: Live on TEST (Nov 15 2026).** Tracker row 294 (PROC-1) and tracker row 295 (PROC-2). John Coester, screen recording "Adding a processor" (Nov 14 2026, 1:55 PM ET; Drive file 19lS81bxUsHUwQPRdLXIGi79dmpFhXdn7), confirmed Nov 14, 2:00 PM ET, on order MD-26-97260. PROC-1 is [PR 271](https://github.com/Johncoester/cla-portal-demo/pull/271), merged at 9d84a0ed, and `supabase/migrations/20261122180000_processor_party_sync.sql` is applied on TEST. PROC-2 is [PR 272](https://github.com/Johncoester/cla-portal-demo/pull/272), merged at b6356798, with no database file.

**What's built**

- Contacts and File Overview were reading two different places. Contacts stored a person on the file with the role Processor. File Overview read the file's processor field, so it still said "Not specified" and showed the red "no processor yet" warning. They now stay in step both ways.
- A Super admin, Admin, Processor, Preprocessor, Sales Person, Sales Team, or Transaction Coordinator can be that person. An outside user is refused in plain words. A contact with no portal login can still be listed on Contacts as Processor, and that listing does not become the file's Processor.
- A one-time copy lines up existing fake TEST files (a demo file, a note that says it is fake, a DEMO- file number, or a generated file number whose contacts use example.test or example.com only). A file that also has another email address is left as it is. MD-26-97260 is not rewritten by that copy when a contact on it uses a CLA email. That database file is applied on TEST. To line a file up, remove the Processor and add them again, or set the Processor on Edit order details, and both screens match.
- On File Overview, people who can already edit parties can click the Processor row, or Choose processor / Change processor. A list of active staff logins opens. The choice is saved the same way as Edit order details, so Contacts shows the same person. Unassigned clears the Processor. Saving Unassigned when the file already has nobody says to choose a staff login or close the window, and the form stays open. A Sales Person, a buyer, or anyone else who cannot edit parties sees the row as it is, with no button.

**What's still missing**

- Nothing left to put this on TEST. PROC-1 and PROC-2 are Live.
- Open tasks that were tied to a previous Processor row are cancelled in the demo when that row is replaced. On TEST, removing the person with Remove from order still cancels those tasks. The automatic replace does not cancel them.

**Links**

- Spec: [docs/specs/file-processor.md](docs/specs/file-processor.md)
- Source: John Coester, Nov 14 2026, 1:55 PM ET, recording "Adding a processor". Tracker row 294 (PROC-1) and tracker row 295 (PROC-2).
- PROC-1: [PR 271](https://github.com/Johncoester/cla-portal-demo/pull/271), merged at 9d84a0ed. Database file `supabase/migrations/20261122180000_processor_party_sync.sql`, applied on TEST. PROC-2: [PR 272](https://github.com/Johncoester/cla-portal-demo/pull/272), merged at b6356798. No database file.

**Decisions**

- The file's processor field stays the one the rest of the portal already uses (notices, messages, the red warning). Contacts is kept as a matching row, not a second Processor.
- John confirmed this list on Nov 14, 2:00 PM ET. The role walkthrough on main was already failing for a separate reason. This change does not touch that walkthrough. Rule 9 was not waived.

---

## Contract intake AI

**How it should work.** A spec is still to come.

**Status: Planned.**

**What's built**

- Nothing that reads a contract automatically. Today, Place Order has an "Upload sales contract" box that saves the file to the order's documents as "Contract / addendum". In Accounting > Contract figures, staff type the contract figures in by hand and can note where each figure came from.

**What's still missing**

- Everything, starting with a spec.

**Links**

- Spec: to come.
- Related pull requests: none.

**Decisions**

- None recorded yet.

---

## Conversation recipients and HR Processor rights (MF-049)

**How it should work.** A Processor created in HR has the same menu and the same file sections as any other Processor, including Accounting when that module is Live. On a file, Start conversation offers only the people on that file (parties, agents, lender, transaction coordinator, and CLA staff assigned to the file). A processor can also type a name and email. That person gets the message the same way Share Files already reaches someone with no portal login: an invite email, and the message waits until they sign in.

**Status: Merged, waiting for a check on TEST.** Merged pull request: [PR 267](https://github.com/Johncoester/cla-portal-demo/pull/267). No new database file. Not Live until someone checks it on TEST. Part 1 of the original note (Accounting missing) was the Admin > Modules switch, turned Live on TEST on Nov 12. This change checks that an HR-created Processor is not still treated as an HR-only Employee.

**What's built**

- An employee whose HR designation is already Processor, Preprocessor, Sales Person, or Transaction Coordinator gets that portal role, including a login that was stored as Employee. Changing the designation to a title that is not one of those four, or archiving the employee, still returns those roles to Employee. A Processing Manager who is already a Processor stays a Processor. Admins and Super admins are left as they are.
- Start conversation lists only people on that file. A contact who exists only on another file is not offered.
- Processors and admins can type a first name, last name, and email. A bad email or a missing name stays on the form and says what to fix. If the email is already on the file and that person has a portal login, they are included. If they have no portal login, or they are not on the file yet, the sender picks buyer, seller, buyer's agent, or listing agent. The portal adds them to the file when needed, then uses the existing Share Files path: invite email, message held until they sign in.

**What's still missing**

- Nothing from the confirmed list. A typed person who is not a buyer, seller, or agent still cannot be invited; that is the same limit Share Files already has. Someone with no portal login still has to be the only person in that conversation.

**Links**

- Spec: [docs/specs/mf-049-conversations.md](docs/specs/mf-049-conversations.md). Source: Francis Santos, Nov 11 2026, "Missing Accounting Section and Conversation Recipient Issues" (forwarded with Matt's ticket). Francis replied "That's correct" the same day.
- Related pull requests: [PR 267](https://github.com/Johncoester/cla-portal-demo/pull/267). The file-only recipient list for the earlier video note is [PR 240](https://github.com/Johncoester/cla-portal-demo/pull/240) (FF-072). Share Files holding a message for someone with no login is [PR 251](https://github.com/Johncoester/cla-portal-demo/pull/251).

**Decisions**

- Francis, Nov 11: Processor 1 should match a regular Processor, the To list should be people on that file, and staff should be able to type a name and email. Francis, Nov 12: an HR-created Processor gets full normal Processor rights. A typed person who is not already on the file is added as a buyer, seller, buyer's agent, or listing agent so the existing invite-and-hold path can be used. No new send path.

---

## Task Builder

**How it should work.** A **Task Builder** page in the admin section where Admins and Super admins build automated workflows ("flows") for title files without code. Each flow starts when something happens on a file (the trigger: order opened, contract received, EMD received or not received after a number of days, title commitment received, closing date set or changed, a number of days before closing). Conditions pick which files it applies to (sales rep, client, transaction type, state, combined with and/or). Actions then run in order: create a task, send an email as a chosen person, create a call task, wait, check again, continue or stop. Each task a flow creates says who it's assigned to (a role on the file or a named person), an optional backup person, who can see it (CLA only, or also the agent, buyer, seller or lender), and its due date. The end goal is a drag-and-drop flowchart screen. This replaces "Workflow definitions" (PR 7, closed) and builds on Task Templates (PR 141).

**Status: In progress. TB-1 Live on TEST (Nov 14). TB-2 merged ([PR 263](https://github.com/Johncoester/cla-portal-demo/pull/263), Nov 14); engine file already applied on TEST as 20261114143634. TB-2b merged ([PR 265](https://github.com/Johncoester/cla-portal-demo/pull/265)); try-and-scope file already applied on TEST as 20261114170335. TB-6 Live on TEST ([PR 389](https://github.com/Johncoester/cla-portal-demo/pull/389), Nov 20).**

| Step | What | Status |
|---|---|---|
| TB-1 | Admin page and permissions, list of flows (name, what starts it, On / Off), history (Owner: Claude) | Live on TEST, [PR 261](https://github.com/Johncoester/cla-portal-demo/pull/261). Grok checked steps 1–7 on TEST, Nov 14 |
| TB-2 | Flow engine: conditions and actions, simple form; the EMD reminder working on TEST (Owner: Claude) | Merged, [PR 263](https://github.com/Johncoester/cla-portal-demo/pull/263). Database file already applied on TEST as `task_flow_engine` version 20261114143634 (repo file `20261121010000_task_flow_engine.sql`). |
| TB-2b | Try on one file; turning on asks new files only or existing open files too (John, Nov 14) (Owner: Claude) | Merged, [PR 265](https://github.com/Johncoester/cla-portal-demo/pull/265). Database file already applied on TEST as `task_flow_try_and_scope` version 20261114170335 (repo file `20261122010000_task_flow_try_and_scope.sql`). |
| TB-3 | Task settings: assigned to (role or named person), optional backup person, who can see it | Planned |
| TB-4 | Email actions with templates and "send as" | Planned |
| TB-5 | Drag-and-drop flowchart screen | Planned |
| TB-6 | Client requests: request an intake form from a buyer, seller or agent; completes itself when they submit it; reminders every N days up to M times; ONE email per person listing everything still needed (John, Nov 20) (Owner: Claude) | Live on TEST, [PR 389](https://github.com/Johncoester/cla-portal-demo/pull/389) merged a034ccc8 Nov 20 2026, 4:27 PM ET. `20261126010000_task_flow_client_requests.sql` applied on TEST as version 20261120212823. |
| TB-7 | Send an email step (saved template or written message with merge fields) and a File closed trigger, for emails like a thank-you after closing; Try on one file sends a test copy only to you (John, Nov 20) (Owner: Claude) | **Live.** [PR 391](https://github.com/Johncoester/cla-portal-demo/pull/391) merged d104c0ff (Nov 21 2026, 12:40 PM ET); `20261127010000_task_flow_email_step.sql` applied on TEST Nov 21 |
| TB-8 | Easier steps (John, Nov 21, by voice): each step says in plain words when it happens; Sales person lists every staff member with a search box; an email step can go to the agents who didn't refer the file (owner intro) (Owner: Claude) | **Live.** [PR 395](https://github.com/Johncoester/cla-portal-demo/pull/395) merged db09aa3d (Nov 21 2026, 1:50 PM ET); `20261128010000_task_flow_non_referring_agents.sql` applied on TEST Nov 21, 1:51 PM ET (v20261121185110). No flows created or turned on |
| TB-9 | Easier to build (John, Nov 21, by voice): flows are called templates ("Template name", "+ New template"); Which files is behind an optional "Limit to certain files" link; each step has its own When box (days after it starts) instead of a separate Wait step; an Insert field list for the email (Owner: Claude) | [PR 398](https://github.com/Johncoester/cla-portal-demo/pull/398) merged Nov 22. No database change |
| TB-10 | Send as a named staff member, with a signature (John, Nov 22, by voice): an email step has From (the file's processor, or any active staff member, for example John for an owner intro) and "Add the sender's signature" (ticked on new email steps). "Recipient first name (from To)" is now "Recipient's first name" (Owner: Claude) | PR open. Migration 20261129010000_task_flow_send_as.sql not applied on TEST yet; until it is, From and the signature box save in the demo only and TEST emails still go from the processor |
| TB-11 | "Task completed" trigger (John, Nov 22, by voice): a template starts when a chosen task is checked off on a file, and its first steps run straight away (e.g. tick "EMD received" and the buyer's email is queued). Which task: any standard task, any task a template makes, or any other task by typing its name (Owner: Claude) | PR open (built on PR 409). Migration 20261129020000_task_flow_task_completed.sql not applied on TEST yet |
| TB-12 | Task Builder says "automations" instead of "templates" (John, Nov 23, by voice: "name it automations"), so they aren't mixed up with Admin > Task Templates or saved email templates (Owner: Claude) | PR open. No database change |

**What's built**

- TB-1: **Admin > Task Builder**, its own menu item, for Admins and Super admins only (everyone else gets "Not authorized"). It lists flows with name, description, what starts it, On / Off, and who changed it last. **+ New flow** and **Edit** take a name, what starts it, days (for "EMD not received" and "Days before closing") and a description. New flows start Off; Turn on / Turn off switch them; nothing is deleted. A History card shows every change.
- TB-2: each flow says **which files** it applies to (transaction type: purchase, cash purchase or refinance; state; sales person — blank means any) and has **steps** run in order: create a task, create a phone call task, wait a number of days, or stop if the EMD has been received. A task goes to everyone on the file with the chosen role (processor, pre-processor, sales person, buyer's agent, listing agent, buyer, seller, transaction coordinator, lender). The page shows each flow's steps, recent runs (flow, file, status, latest step) and a **Check files now** button. A flow needs at least one task step before it can be turned on. The database starts flows when an order is opened, the EMD is marked received, or the closing date is set or changed, and every 15 minutes checks the day-based triggers and waits. Nothing in it can stop an order from saving.
- TB-6 (John, Nov 20): a **Request a form from a party** step: which intake form, who it goes to, due in, and reminders (every N days, up to M times). The request is the party's own form task, so it is done when they submit it. Each person gets **one email per file** listing everything still needed from them, and reminder emails go at most once a day, listing what is still open (outbox only). A test run adds the tasks but emails nobody. Spec: TB-6 in [docs/specs/task-builder.md](docs/specs/task-builder.md).
- TB-7 (John, Nov 20): a **Send an email** step (a saved template from Admin > Email Templates, or a subject and message written on the step, with merge fields like {{buyer_first_name}} and {{property_address}}) and a **File closed** trigger, so a flow can send a thank-you two days after closing. Emails wait in the outbox until the mail switch is on; Try on one file sends the test copy only to the admin trying it. Spec: TB-7 in [docs/specs/task-builder.md](docs/specs/task-builder.md).
- TB-2b (John, Nov 14): **Try on one file** runs a flow once on a chosen open file, now, even while the flow is Off, with waits skipped so every step shows at once. Its tasks are real tasks on that file marked "Test run", and it never counts as the flow's real run there. **Turn on** asks which files: **New files only** (the default: files opened after it was turned on) or **Existing open files too**, so turning a flow on never sweeps the open files already there by surprise. An "Order opened" flow only ever runs on new orders. The list and History show which was picked.

**What's still missing**

- TB-2, TB-2b and TB-6 database files are applied on TEST. John tests the TB-6 flow himself before Grok tests it.
- "Contract received" and "Title commitment received" can be saved but not turned on yet.
- On TEST a new order's flow tasks appear at the next 15-minute check (or **Check files now**), after Place Order has added the people.
- Named person, optional backup person, and who can see a task (TB-3); emails (TB-4); drag and drop (TB-5).
- Clients and agents can see tasks assigned to them but only staff mark them done (open question for John).
- TB-6: request emails go to people with a portal account (a party's request waits until they accept their invite); one email per person per file, not one across all their files.

**Links**

- Spec: [docs/specs/task-builder.md](docs/specs/task-builder.md)
- Related pull requests: [PR 7](https://github.com/Johncoester/cla-portal-demo/pull/7) (workflow definitions, closed), [PR 141](https://github.com/Johncoester/cla-portal-demo/pull/141) (task templates with due dates), [PR 218](https://github.com/Johncoester/cla-portal-demo/pull/218) (roadmap: Workflow definitions as Planned)

**Decisions**

- John, Nov 13: its own admin menu item (not under Task Templates); Admins and Super admins only; tasks can be assigned by role or to a named person; a backup person is optional, added on each task. John, Nov 14: a flow can be tried on one file first, and turning it on defaults to new files only. John, Nov 20: client requests in Task Builder, with one email per person listing everything still needed, not one email per request. John, Nov 20: an email step and a File closed trigger; flows stay Off until he has tested them and turns them on. Still open: whether clients and agents can tick off tasks.
- John, Nov 21: each step says in plain words when it happens ("2 days after the order opens: create this task, due 1 day later"); Task Builder's Sales person choice lists every staff member with a search box (being the sales person is set on the file); a Send an email step can go to the agents who didn't refer the file, using the file's Source of business, for his owner intro email. Open: Place Order and the file still offer only Sales Person and Sales Team as salespeople (Janine, Nov 18), so an Admin who sells can't be added there yet.
- John, Nov 21 (second voice pass): call them templates; hide Which files behind an optional link; put "when" on each step instead of a Wait step; add an Insert field list so nobody types {{codes}}. Wait steps stay in saved templates and the engine; the form shows them as each step's day.

---

## CRM Excel import (CRM-IMPORT-XLSX)

**How it should work.** On every CRM import screen (Import Leads, Import Clients, and Import Notes on either), an admin can pick a CSV or an Excel file (.xlsx or .xls). Windows' file picker was hiding Excel files because the box only accepted CSV. The first sheet is read. Dates show as month/day/year. Empty cells stay empty. The rest of the import is the same as a CSV: map the columns, preview, then import, with the same size and row limits.

**Status: Merged, waiting for a check on TEST.** Tracker row CRM-IMPORT-XLSX. Requested by John Coester, Nov 14 2026, 1:42 PM ET, after a screen recording of the file picker on Import Notes (on Leads). Pull request: [PR 270](https://github.com/Johncoester/cla-portal-demo/pull/270). Not Live until someone tries an Excel file on TEST. No database change.

**What's built**

- The upload box accepts .csv, .xlsx, and .xls. The heading and the help text say CSV or Excel. The Create New menu says the same.
- An Excel file's first sheet becomes the same rows the CSV import already uses. A file with more than one sheet says which sheet was used. A password-protected or unreadable file says what to do, in plain words.
- The spreadsheet reader is stored in the portal and loads only after an Excel file is picked.

**What's still missing**

- Not checked on TEST yet. Companies do not have their own import screen; this does not add one.
- A date cell that also has a time keeps the time after the date. A date with no time is month/day/year only.

**Links**

- Spec: [docs/specs/crm-import-excel.md](docs/specs/crm-import-excel.md)
- Related pull requests: [PR 270](https://github.com/Johncoester/cla-portal-demo/pull/270).

**Decisions**

- John, Nov 14: accept .xlsx and .xls on the CRM import screens built from the Janine import page, and keep mapping, preview, limits, chunks, the error CSV, and resume the same. Read the first sheet only. No database change.

---

## CRM import phone and website checks (CRM-IMPORT-PHONE-WEB)

**How it should work.** On Import Leads and Import Clients, Preview flags a Phone or Mobile that is not a 10-digit number. Eleven digits starting with 1 are accepted. A blank is fine. A web address with no http:// or https:// gets https:// in front when it is a real site. An address that is still not a web address is an error on that row, in plain words. Those rows are not imported.

**Status: In review.** John Coester confirmed this Nov 17 2026 as CRM import fix 3 of 5. Pull request: [PR 313](https://github.com/Johncoester/cla-portal-demo/pull/313). Not Live. No database change. The preview already draws each row's message, so the check runs in the hosted import before the database call.

**What's built**

- A short Phone or Mobile is an error on that row, with a plain reason, and is not sent. A leading 1 on an 11-digit number is stored as 10 digits, like 301-555-0101.
- A bare web address is sent with https:// in front, and the preview names the address it will save. An address that is not a site is a plain error on that row. A database check message is rewritten in plain words if one still comes back.

**What's still missing**

- Not checked on TEST yet. Import Notes does not use these fields.

**Links**

- Spec: [docs/specs/crm-import-phone-web.md](docs/specs/crm-import-phone-web.md)
- Related pull requests: [PR 313](https://github.com/Johncoester/cla-portal-demo/pull/313).

**Decisions**

- John, Nov 17: do this in the import preview, with no database change. A bad phone is skipped. A bare web address gets https:// when it is a real site.

---

## CRM import error CSV includes duplicates (CRM import fix 4 of 5)

**How it should work.** After a preview or an import, Download error CSV lists every row that was not imported. A row that failed a check is still there, with the same message as before. A row skipped as a duplicate is there too, with a plain reason: either it repeats an earlier row in the file ("Duplicate within file, row 3") or it matches a lead or client already in the CRM ("Duplicate of existing lead: Robin Template / robin.template@example.test"). The button shows when there are errors or duplicates. A file whose every row is ready does not offer the download.

**Status: In progress.** CRM import fix 4 of 5. John Coester confirmed this item. Pull request: [PR 316](https://github.com/Johncoester/cla-portal-demo/pull/316). No database change. Not Live until this is merged and someone tries a duplicate file on TEST.

**What's built**

- The error CSV keeps the row number, the original columns, and the message, and adds a Reason column.
- Duplicate rows are included. A repeat of an earlier email, phone, or note in the same file names that row. Any other duplicate names the lead or client already on file.
- Preview and the summary both offer the download when at least one row was skipped. The file is built in the browser in one pass, including a 10,000-row file. That helper is loaded at cache stamp 202611242290.

**What's still missing**

- Not checked on TEST yet. The import page is now loaded at cache stamp 202611242290, including from the portal shell, so a saved copy of the old page is not used.
- The earlier-imports list still opens a table of rows. It does not download this CSV.

**Links**

- Spec: [docs/specs/crm-import-error-csv.md](docs/specs/crm-import-error-csv.md)
- [PR 316](https://github.com/Johncoester/cla-portal-demo/pull/316). No database file.

**Decisions**

- John Coester confirmed CRM import fix 4 of 5. Client-side only. No SQL. Duplicate rows belong in the same error CSV as the other skipped rows.

---

## Recording calculator county (REC-CALC-1)

**How it should work.** On the Accounting tab, Calculate fees from CLA rates uses the order's county. If that county is not on CLA's rate list, the calculator stops and says so, in plain words, and it does not add fee lines. On Place Order and Edit order details, County is a list of the counties CLA has rates for in that state, so it cannot be typed wrong. A county already saved that is not on the list stays visible and is marked not matched until someone picks one that is.

**Status: Live on TEST (Nov 15 2026).** Tracker row 297 (REC-CALC-1). John Coester, Nov 14 2026, 6:07 PM ET, item 1 of the recording calculator fixes from Claude's review. [PR 276](https://github.com/Johncoester/cla-portal-demo/pull/276) is merged. No database file.

**What's built**

- A county the rate sheet does not know (for example Mongomery) no longer calculates state taxes by themselves. On a $600,000 Montgomery purchase that typo had left out $10,910 of county recordation and transfer tax. The screen says: "We couldn't find this county in CLA's rates. Pick the county from the list, then calculate again." No fee lines are produced.
- A county that is on the list, including Montgomery, still calculates the same way as before, including those county taxes.
- Place Order and Edit order details use a County list from CLA's rates, limited to the order's state. Leaving it blank still fills the county from the address or the ZIP. A saved county that is not on the list is shown as not matched so it can be read and replaced.

**What's still missing**

- Nothing left on this item.
- States other than Maryland, Virginia, the District of Columbia, and Florida still are not in CLA's rates. The calculator already said so, and it still does.

**Links**

- Spec: [docs/specs/recording-calculator-county.md](docs/specs/recording-calculator-county.md)
- Source: John Coester, Nov 14 2026, 6:07 PM ET, item 1 of Claude's review of the recording calculator. Tracker row 297.
- [PR 276](https://github.com/Johncoester/cla-portal-demo/pull/276). No database file.

**Decisions**

- When the county is not on the rate sheet, do not calculate at all. Do not fall back to state taxes only.
- The county list is the rate sheet's own county list for that state. A saved value that is not on it stays on the screen, marked not matched, until a listed county is chosen. Saving the rest of the order does not wipe that saved value.

---

## Recording calculator documents (REC-CALC-2)

**How it should work.** On the Accounting tab, Calculate fees from CLA rates asks how many documents to record and how many pages each one has. The four documents are the deed, the deed of trust, a release, and a power of attorney. A purchase with a loan starts at 1 deed of 3 pages, 1 deed of trust of 30 pages, and no release or power of attorney. Those counts are what the fee calculation uses. They are saved with the other calculator answers and come back the next time. A count or a page number that is not a whole number in the allowed range is pointed out in plain words, and nothing is calculated until it is fixed.

**Status: Live on TEST (Nov 15 2026).** Tracker row 298 (REC-CALC-2). John Coester, Nov 14 2026, 6:52 PM ET, item 2 of the recording calculator fixes from Claude's review. [PR 277](https://github.com/Johncoester/cla-portal-demo/pull/277) is merged. No database file.

**What's built**

- Documents to record, with a count and a pages box for the deed, the deed of trust (DOT), a release, and a power of attorney (POA).
- Starting counts match the calculator for that kind of file. A purchase with a loan: deed 1 and 3 pages, deed of trust 1 and 30 pages, release 0, power of attorney 0. A file with no loan starts with no deed of trust. A refinance still starts the way the calculator starts today, including one release. On a purchase, the release count that follows the payoffs is REC-CALC-3.
- The counts are sent into the fee calculation and saved with the other calculator answers, so they are filled in again next time.
- A count must be a whole number from 0 to 10. Pages must be a whole number from 1 to 500. Anything else shows a plain message under the list and does not calculate. What was typed stays on the screen.

**What's still missing**

- Nothing left on this item. The release count on a purchase is REC-CALC-3, and the live fee sheet is REC-CALC-4. Both are Live.

**Links**

- Spec: [docs/specs/recording-calculator-documents.md](docs/specs/recording-calculator-documents.md)
- Source: John Coester, Nov 14 2026, 6:52 PM ET, item 2 of Claude's review of the recording calculator. Tracker row 298.
- [PR 277](https://github.com/Johncoester/cla-portal-demo/pull/277). No database file.

**Decisions**

- Use the calculator's own starting counts for each kind of file. Do not set the release count from the payoffs in this change.
- Save the counts in the calculator answers already stored on each calculated fee. No new database file.

---

## Recording calculator releases (REC-CALC-3)

**How it should work.** On a purchase, Documents to record starts the release count at the number of payoffs on the file. The person can change that number. A count they already saved stays, even if the payoffs later change. A refinance is unchanged.

**Status: Live on TEST (Nov 15 2026).** Tracker row 299 (REC-CALC-3). John Coester, Nov 14 2026, 6:52 PM ET, item 3 of the recording calculator fixes from Claude's review. [PR 278](https://github.com/Johncoester/cla-portal-demo/pull/278) is merged. No database file.

**What's built**

- A purchase with no payoffs still starts at no releases. One payoff starts at one release. Two payoffs start at two.
- On a Montgomery purchase, one release is a Recording fees – Release line of $50, paid by the seller.
- If the person saves a different release count, that saved number is what comes back next time.
- A refinance still starts with the calculator's own release count. It is not set from the payoffs.

**What's still missing**

- Nothing left on this item. The live fee sheet is REC-CALC-4, and it is Live.

**Links**

- Spec: [docs/specs/recording-calculator-releases.md](docs/specs/recording-calculator-releases.md)
- Source: John Coester, Nov 14 2026, 6:52 PM ET, item 3 of Claude's review of the recording calculator. Tracker row 299.
- [PR 278](https://github.com/Johncoester/cla-portal-demo/pull/278). No database file.

**Decisions**

- Only purchases use the payoff count. A refinance keeps the calculator's starting release count.
- A saved release count wins over the number of payoffs. No new database file.

---

## Recording calculator live sheet (REC-CALC-4)

**How it should work.** Calculate fees reads CLA's live rate sheet. The form says when those rates were loaded. If the sheet cannot be reached, the form says so and the fees stay on the saved copy (November 16 since REC-CALC-5).

**Status: Live on TEST (Nov 15 2026).** Tracker row 300 (REC-CALC-4). John Coester, Nov 14 2026, 6:52 PM ET, item 4 of the recording calculator fixes from Claude's review. [PR 279](https://github.com/Johncoester/cla-portal-demo/pull/279) is merged at 8bc66f6c. Nothing else was left on this item. No database file.

**What's built**

- The form loads the live "CLA Fee Tables (Live - Calculator)" sheet with the calculator's own loader. No password is used. The sheet is already shared to anyone with the link.
- When that works, the form says "Rates from the live sheet, loaded [date and time]" in Eastern time, and the preview uses those rates.
- When it does not work, the form says "Using the saved copy from Nov 16 because the live sheet couldn't be reached" and the fees come from that saved copy.
- The portal's numbers are checked against the calculator for Montgomery, Prince George's, Baltimore City, DC under and over $400,000, Fairfax, and a Maryland refinance. Those checks use the saved copy.

**What's still missing**

- Nothing.

**Links**

- Spec: [docs/specs/recording-calculator-live-sheet.md](docs/specs/recording-calculator-live-sheet.md)
- Source: John Coester, Nov 14 2026, 6:52 PM ET, item 4 of Claude's review of the recording calculator. Tracker row 300.
- [PR 279](https://github.com/Johncoester/cla-portal-demo/pull/279), merged at 8bc66f6c. No database file.

**Decisions**

- Use the calculator's own loader. Do not change the calculator or the sheet.
- If the sheet needed a password, stop. It did not.
- Tests do not call the live sheet. A failed read is tested with a stand-in. No new database file.

---

## Recording calculator Virginia refinance and Hampton Roads fee (REC-CALC-5)

**How it should work.** A Virginia refinance that pays nothing off is taxed at the full deed-of-trust rate, not the refinance rate. Virginia purchases in Hampton Roads add the $0.06 per $100 regional transportation improvement fee, paid by the seller.

**Status: In review (Nov 15 2026).** John Coester, Nov 15 2026, after Claude's Lodestar comparison test (findings F1 and F2). Calculator change: [calculator PR 1](https://github.com/Johncoester/cla-closing-cost-calculator/pull/1). Portal copy: this pull request. No tracker row yet. No database file.

**What's built**

- The Hampton Roads row is on the live rate sheet (Transfer_Taxes row 103), so live quotes already include it.
- The portal's copy of the calculator code and its saved copy of the rates are refreshed to calculator commit 54d10a2. The saved-copy note now says Nov 15.
- New checks in test/test-fee-engine.js: Virginia refinance with and without a payoff, the Hampton Roads fee on Virginia Beach, and the Maryland original mortgagor note.
- Nov 16 (John, after Melissa's answers): a Maryland refinance with a payoff shows a note that the new-money-only recordation tax assumes the borrower signs the original mortgagor affidavit (Tax-Property 12-108(g)). The saved rate copy now also has Melissa's Nov 16 rates (Caroline recordation $5.00/$500; Caroline first-time buyer $75,000 in total; Baltimore City $22,000 transfer tax exemption at $249,900 or less), which are on the live sheet too. Calculator commit ee6825a.

**What's still missing**

- Nothing in the portal. The calculator pull request still needs John's OK to merge.

**Links**

- Spec: [docs/specs/recording-calculator-va-refi.md](docs/specs/recording-calculator-va-refi.md)
- Source: John Coester, Nov 15 2026, Lodestar comparison test (Calculator vs Lodestar Test sheet).

**Decisions**

- Anne Arundel lien certificate stays at $0 (Melissa, Oct 26 2026): Lodestar charges $50, but CLA does not order one there.
- tools/vendor-cla-calculator.js is no longer in the repo, so the copy was made by hand; VENDOR.json records the commit and checksums.

---

## Recording calculator finds every county (REC-CALC-6)

**How it should work.** Any county or independent city in Maryland, Virginia, Florida or DC gets fees from Calculate fees from CLA rates. A county with rows of its own on the rate sheet uses them. Every other county uses the statewide rows, the same as the quote calculator. Spellings that mean the same place match ("Hillsborough County", "City of Fairfax", "Saint Johns", "Prince Georges"). A name that is not a county of that state is still refused.

**Status: Built, not merged.** REC-CALC-6. Pull request: [PR 296](https://github.com/Johncoester/cla-portal-demo/pull/296). John Coester, Nov 15 2026 (voice: "make sure the fees are actually pulling to the portal", then "fix whatever's needed"), assigned to Claude. Built on top of REC-CALC-5 (PR 292, merged). No database file.

**What's built**

- Claude ran 23 orders through the fee engine against the fee sheet. The amounts matched everywhere it ran. Two orders got no fees at all: Virginia Beach City and Hillsborough County came back "We couldn't find this county". The rate sheet only names counties that have a row of their own (27 in Virginia, 2 in Florida), and the portal treated every other county as unknown.
- The county list on Place Order and Edit order is now the whole state: 24 in Maryland, 133 in Virginia, 67 in Florida. The names come from the Census table the portal already ships for the ZIP lookup.
- Same-place spellings match. "Fairfax" stays the county and "Fairfax City" the city, because Virginia has both.
- When a tax comes to $0.00 on a file (Montgomery recordation tax on a $100,000 principal residence), the preview now says so instead of silently leaving the line out.
- A test (`test/test-county-match.js`) calculates all 224 counties and cities and checks the two orders that failed.

**What's still missing**

- The tests use the saved copy of the rates, not the live sheet, because a test that needs the internet fails at random. A daily check that compares the live sheet with the saved copy and reports any difference is not built.
- The 23-order comparison checked recording fees and taxes. Title premiums and CLA fees were not compared line by line.

## Recording calculator Maryland loan above the price (REC-CALC-7)

**How it should work.** In Maryland, when the buyer's loan is bigger than the purchase price, Calculate fees adds county recordation tax on the part of the loan above the price. In Prince George's it also adds the 1.4% county transfer tax on that part. The buyer pays it. Each shows as its own line, such as "County recordation tax on loan above price".

**Status: In review (Nov 16 2026).** John Coester, Nov 16 2026, after Claude ran Francis's closed files through the calculator and Melissa Gamble answered. Calculator [PR 2](https://github.com/Johncoester/cla-closing-cost-calculator/pull/2) and this portal PR. No database file.

**What's built**

- The rule is in the calculator's own code (calculator PR 2), copied into `js/data/vendor/cla-calculator/`. The rate sheet does not change.
- The tax uses the price's bracket rate (Whole brackets) or the bands the loan reaches above the price (Montgomery's Marginal brackets).
- Nothing changes when the loan is at or below the price, on a cash deal or refinance, or outside Maryland. Virginia already taxes the whole deed of trust.
- The fee's explanation shows loan − price and the rate used.
- Checked against two closed files to the penny: MD-26-32159 ($63.25 + $158.02) and MD-26-32155 ($561 + $1,428).

**What's still missing**

- Nothing.

**Links**

- Spec: [docs/specs/recording-calculator-md-loan-above-price.md](docs/specs/recording-calculator-md-loan-above-price.md)
- Confirmed tax rules (all recording calculator work): [docs/specs/recording-calculator-tax-rules.md](docs/specs/recording-calculator-tax-rules.md)
- Source: John Coester, Nov 16 2026; Melissa Gamble's email reply, Nov 16 2026.

**Decisions**

- Melissa Gamble, Nov 16: collect recordation and transfer tax on the amount above the price. Assignment fees are not added to the price.
- The Baltimore City exemption split (Melissa: the exemption applies to the buyer's side) is not changed here. Lodestar and two closed files (Montgomery, Washington County) split it 50/50, so John decides first.


## Recording calculator Pennsylvania, West Virginia and Michigan (REC-CALC-8)

**How it should work.** Calculate fees works on Pennsylvania and West Virginia orders. Recording fees and taxes match CLA's Lodestar calculator, and PA title premiums follow the TIRBOP rates that Fidelity files.

**Status: Built, not merged (Nov 23 2026).** John Coester, Nov 23 2026 (voice), assigned to Claude. Calculator [PR 3](https://github.com/Johncoester/cla-closing-cost-calculator/pull/3) and this portal PR. No database file. The rows are already on the live fee sheet.

**What's built**

- PA and WV are calculator states. The copied calculator code and saved rates include PA and WV.
- PA charges the 1% state transfer tax plus the local rate, split 50/50 (Philadelphia 3.578%). Municipalities with their own rate are rows the engine uses when given `area`.
- WV charges the state excise tax plus the county rate, paid by the seller. WV premiums follow Fidelity's WV rate manual (Oct 21, 2026).
- PA premiums: owner's and lender's issued together cost one charge on the higher amount. Homeowner's costs the sale rate +10%. Refinances use the non-sale rate. CPL is $125.
- Tests: York and Philadelphia taxes, Pittsburgh with `area`, Berkeley WV excise.

**What's still missing**

- A municipality field on the order. Until then, PA uses the standard local rate and warns which towns differ.
- CLA's PA/WV settlement fees. Janine and Francis enter them in CLA_Fees.

**Links**

- Spec: [docs/specs/recording-calculator-pa-wv.md](docs/specs/recording-calculator-pa-wv.md)
- Source: John Coester, Nov 23 2026 (voice).

## Recording calculator fills in fees by itself (REC-CALC-9)

**How it should work.** Opening a file fills in its fees from CLA rates once the order has the basics. Staff don't press Calculate fees.

**Status: Built. FEES-AUTOFILL-RACE follow-up not merged yet.** John Coester, Nov 24 2026 (voice), assigned to Claude (REC-CALC-9). Follow-up FEES-AUTOFILL-RACE, Owner Grok, from e2e-roles-test runs 360, 363 and 364 on Nov 25–26 2026. No database file. Cache stamp 202611313600.

**What's built**

- Fees fill in once the order has: state, county, purchase or refinance, and price or loan. In MD and DC it also needs primary residence and first-time buyer.
- A purchase starts with one release, because payoffs aren't known yet.
- Fees fill in again when the price, loan, county, type or answers change. Lines changed by hand are kept.
- Closed or cancelled files and older files with hand-typed fees are left alone.
- The Accounting card says what was filled in, or what the order still needs.
- Uses the live rate sheet.
- Opening the same file twice at once (for example Overview, then Tasks) shares one fill, so the fee ledger is not written twice.
- If two fills still overlap, a fee that is already on the ledger is kept instead of failing with a conflict.

**What's still missing**

- FEES-AUTOFILL-RACE is not merged yet. The automatic role test's email check, and a Place Order test that changes the state to Florida without updating the county, are tracked separately.

**Links**

- Spec: [docs/specs/recording-calculator-auto-fill.md](docs/specs/recording-calculator-auto-fill.md)
- Source: John Coester, Nov 24 2026 (voice). FEES-AUTOFILL-RACE: e2e-roles-test runs 360, 363 and 364.

**Decisions**

- No database change. The unique index on an active calculated fee (deal and fee key) stays as it is. A second fill treats a conflict as "already present" and reads the existing row.
## Unused money-input files (TEST-CLEANUP-MONEY)

**How it should work.** The money helpers live in one place. A page file that only passes them through, and test loaders that only exist for that page file, are not kept.

**Status: In progress.** Tracker row 292 (TEST-CLEANUP-MONEY). John Coester, Nov 14 2026, 1:41 PM ET, after Claude approved PR 269 (TEST-CLEANUP-4). Not Live until this is merged. No database file. Nothing on a screen changes.

**What's built**

- The portal already reads the money helpers from the shared constants. The extra page file that only passed them through is removed.
- The money-save check reads those same helpers from the shared constants.
- The two test loaders that pretended the extra page file had failed are removed, and the test runner no longer loads them.

**What's still missing**

- Not checked as merged yet.

**Links**

- Spec: [docs/specs/test-cleanup-money.md](docs/specs/test-cleanup-money.md)
- Source: John Coester, Nov 14 2026, 1:41 PM ET, after Claude approved [PR 269](https://github.com/Johncoester/cla-portal-demo/pull/269). Tracker row 292.

**Decisions**

- A repo-wide search found no page, home page, smoke check, or walk-through import of these files. The only import was the money-save check, which now uses the shared constants.
- No cache stamp. No served page import changed. No database file.

---

## Edit File Number (FF-050)

**How it should work.** New files still get a number automatically. On a file, Configuration has Edit File Number so staff can change that file's number to match CLA's internal numbering or a transaction reference. The new number shows on Open Orders, the file header, and search. A number already used on another file is refused. The activity log keeps the old number.

**Status: In progress.** Tracker row 176 (FF-050). Francis's email, no video. John Coester, Nov 15 2026. Not Live until this is merged and `supabase/migrations/20261123020000_edit_file_number.sql` is applied on TEST.

**What's built**

- Configuration on the file overview, for staff who can already edit the file, with Edit File Number under it.
- The number is checked before it is saved. A blank number, a number that is too long, or a mark that is not allowed is pointed out in plain words, and what was typed stays on the form.
- A number already on another file is refused, and the old number stays.
- The activity log says the old number and the new one.
- A new order still gets a generated number.

**What's still missing**

- Not checked on TEST yet. Not Live until the database file is applied on TEST.

**Links**

- Spec: [docs/specs/edit-file-number.md](docs/specs/edit-file-number.md)
- Source: Francis's email, tracker row 176. No video.

**Decisions**

- Only staff who can already edit the file can change the number. A sales person, buyer, seller, or agent cannot.
- The database file writes the activity note when the number changes, and refuses a blank or duplicate number in the same words as the screen. New files still get their number from the existing automatic numbering.

---

## Cash to close from the order (QF-1)

**How it should work.** The sale price, the deposit and the loan amount show on the Closing Disclosure as read-only lines from the order, the way Qualia shows them in teal. They count in Cash to Close. They are not saved as extra fee rows. Staff change them on File Overview.

**Status: In progress.** QF-1. Francis's Qualia Fees / Closing Disclosure video, file MD-26-32954. John Coester, Nov 14 2026, 10:42 PM ET, "Fix it", option (a). Not Live until this is merged and checked on TEST. No database file.

**What's built**

- K.01 and M.01 are the sale price. L.01 is the deposit. L.02 is the loan amount. Each says "From the order" and cannot be typed over.
- On the video's figures (sale $625,000, loan $500,000, deposit $10,000, seller credit $3,000, borrower closing costs $36,610.67, and $847.36 of adjustments) cash to close is $149,458.03.
- A purchase with no sale price, or with no loan amount at all, is not called Balanced. A loan of 0 is a cash purchase.
- A typed fee already named Sale Price of Property, Deposit, or Loan Amount is kept, and the order figure for that line is not added again.

**What's still missing**

- Not checked on TEST yet. The other gaps in that video are not part of this item.

**Links**

- Spec: [docs/specs/cash-to-close-order-lines.md](docs/specs/cash-to-close-order-lines.md)
- Source: Francis's Qualia Fees / Closing Disclosure video, and John's email of Nov 14 2026, 10:42 PM ET, section 6.2 item 1.

**Decisions**

- Option (a): derive the lines when the page is read. Do not store them. That keeps the Nov 7 rule that contract figures are not a second copy on the fee ledger.
- A typed line with the same name is the one copy. The screen says to remove it if File Overview should be the source.

---

## Loan split (FF-053)

**How it should work.** Under Loan, Mortgage Brokerage and Mortgage Broker are two sections. Mortgage Brokerage is the company, with Edit and Switch. Mortgage Broker is the person: search and select people already saved at that brokerage, or add a new contact. One brokerage can have more than one broker.

**Status: In progress.** Tracker row 184 (FF-053). Francis confirmed it by email on Nov 11 2026, 2:37 PM ET. John Coester, Nov 15 2026, next weekend item. Pull request: [PR 284](https://github.com/Johncoester/cla-portal-demo/pull/284). Not Live until this is merged and `supabase/migrations/20261123030000_loan_broker_split.sql` is applied on TEST.

**What's built**

- Mortgage Brokerage shows the company name, with Edit Mortgage Brokerage and Switch Mortgage Brokerage.
- Mortgage Broker shows each broker's name, phone, and email. Search stays inside that brokerage. Add Mortgage Broker creates the contact. A second broker can be added.
- The loan officer and the lender processor stay under Lender contacts.
- Place Order still asks for the brokerage company name only.
- A blank brokerage, a blank broker name, or an email that is not valid is pointed out, and what was typed stays.

**What's still missing**

- Not checked on TEST yet. Not Live until the database file is applied on TEST.
- The brokerage contact name, phone, email, and address are FF-090, not this item. Switching the company does not remove brokers already on the file.

**Links**

- Spec: [docs/specs/loan-split.md](docs/specs/loan-split.md)
- Source: Francis, tracker row 184. Confirmed Nov 11 2026, 2:37 PM ET.

**Decisions**

- A broker is a lender contact marked Mortgage Broker, not a new role on the file. That keeps file access the same.
- The brokerage stays the company name already stored on the order. Contact name, phone, email, and address are FF-090.

---

## Mortgage brokerage contact (FF-090)

**How it should work.** Mortgage Brokerage on the file shows the brokerage company and its contact: name, phone, email, and address. Staff pick a saved broker or type one. The values stay on the file. The Settlement Statement and Closing Disclosure page 5 show that broker.

**Status: In progress.** Tracker row 326 (FF-090). Francis Santos, email Nov 16 2026, 3:10 PM ET (Gmail msg 1a1e5fbfe4183a9f). Medium. Pull request: [PR 305](https://github.com/Johncoester/cla-portal-demo/pull/305). Not Live. The database file is not applied on TEST.

**What's built**

- Mortgage Brokerage shows the company, contact name, phone, email, and address.
- Edit opens those fields. A saved-broker list works like the lender list: pick a person or a company, or type them. Save keeps the values on the file and can add the person as a mortgage broker.
- A blank company name, a phone that is not 10 digits, or an email that is not valid is pointed out, and what was typed stays.
- Someone who cannot edit the file sees the contact and no buttons. A buyer or a salesperson cannot save a change.
- Place Order asks for the same fields. They are optional.
- The Settlement Statement header names the mortgage broker. Closing Disclosure page 5, Mortgage Broker column, shows the company, address, contact, email, and phone.

**What's still missing**

- Not checked on TEST. Not Live until `supabase/migrations/20261124130000_brokerage_contact.sql` is applied on TEST and someone checks it there.
- NMLS and license numbers for the mortgage broker are not collected.

**Links**

- Spec: [docs/specs/brokerage-contact.md](docs/specs/brokerage-contact.md)
- Source: Francis Santos, Nov 16 2026, 3:10 PM ET. Tracker row 326.

**Decisions**

- The contact is stored on the file, the same way the lender contact is. A saved person can be picked. The address stays on the file because contacts do not keep an address.
- The company name already stored for FF-053 is the Name on the CD. A name typed only in CD details still shows when the file has no company.

---

## Earnest and commission panels (MF-051)

**How it should work.** Under Earnest and Commission, Listing Agent Commission and Selling Agent Commission are two panels, side by side. Each one is commission base × commission percent, plus an additional amount, equaling the commission amount. Paid by is Buyer, Seller, or Split. Split is a dollar amount from each. The base starts as the sales price. This is the layout of the Agent fees box.

**Status: In progress.** Tracker row 182 (MF-051), which is the same item as FF-051 (row 177) and FF-075 (row 274). Francis confirmed the numbered list on Nov 11 2026, 2:36 PM ET, and chose option 1 on Nov 13 2026, 12:46 PM ET. John Coester, Nov 15 2026. Pull request: [PR 285](https://github.com/Johncoester/cla-portal-demo/pull/285), merged. `supabase/migrations/20261123040000_earnest_commission_panels.sql` is applied on TEST. Not Live until the walkthrough is checked again.

**What's built**

- The Agent fees box shows Listing Agent Commission and Selling Agent Commission next to each other on a computer, and one under the other on a phone. The selling agent panel is the buyer's agent side.
- Commission base defaults to the sales price. The percent and the commission amount stay in step. An additional amount is added on top.
- Paid by can be Buyer, Seller, or Split. The two split amounts must add up to the commission amount.
- The admin fee and the other fees stay. A commission of 3% on a $950,000 sale is still $28,500, paid by Seller, when there is no additional amount.
- Accounting still gets the commission from Agent fees, in section H.
- The walkthrough reads the percent from Commission % and the dollar amount and payer from Commission amount. The database file finds the existing payer rule in the form Postgres stores (`payer = ANY (ARRAY[...])`).

**What's still missing**

- The database file was applied on TEST. Not Live until the walkthrough is checked again. The first apply stopped on the payer-rule check; it was applied again after that check was pointed at the form Postgres stores.
- A split, or a commission with its own base, is not rewritten when the sales price changes.

**Links**

- Spec: [docs/specs/earnest-commission-panels.md](docs/specs/earnest-commission-panels.md)
- Source: Francis, Earnest & Commission Section, Nov 11 2026, 10:02 AM ET, confirmed 2:36 PM ET. Option 1 confirmed Nov 13 2026, 12:46 PM ET.

**Decisions**

- Option 1: the panels are the Agent fees box, not a second commission section. The amounts stay in deal_agent_fees.
- The selling agent is the buyer's agent side already on the file. The panel title is Selling Agent Commission.

---

## Agent-side transaction coordinator (FF-088)

**How it should work.** When a processor places an order, the buyer's transaction coordinator and the listing transaction coordinator are the agents' coordinators. Each one is an outside contact, with or without a portal login. They are saved on the file and can be added or changed later from Parties or Order Contacts. The CLA Title Transaction Coordinator is still an active staff login.

**Status: In progress.** Tracker item FF-088. Francis Santos, Nov 16 2026, 3:10 PM ET (message 1a1e5fbfe4183a9f), on order MD-26-97386. Pull request: [PR 301](https://github.com/Johncoester/cla-portal-demo/pull/301). The Nov 16 database file is on TEST. Place Order still does not open the new file when an agent's coordinator is typed. Tracker item E2E-ORDER-1 (row 329). Pull request: [PR 308](https://github.com/Johncoester/cla-portal-demo/pull/308). Not Live until `supabase/migrations/20261124170000_agent_tc_role_check.sql` is applied on TEST.

**What's built**

- Place Order, Agents, takes a person, company, phone, and email for each side's coordinator. A bad email or a partial phone is pointed out, and what was typed stays. The order no longer reports the same staff-login sentence twice.
- Parties shows both coordinators, with Add or Change. Order Contacts can add either role and can edit the person's name, email, phone, and company.
- An outside contact, or an outside login, saves as that agent's coordinator. The same person is still refused as the CLA Title Transaction Coordinator. A staff login can still be that CLA coordinator.
- The new database file adds Buyer Agent TC and Listing Agent TC to the file's people-role list and keeps every role that list already allowed. No page file changed. No cache stamp.

**What's still missing**

- Not Live until `supabase/migrations/20261124170000_agent_tc_role_check.sql` is applied on TEST. Until then, typing a coordinator creates the order, leaves the coordinator off, and stays on Place Order.
- Nothing for the invite: since Nov 20 2026 Invite to portal is offered on these two roles (TC-INVITE-1, below). A person who already has an outside login can still be picked.

**Links**

- Spec: [docs/specs/agent-side-tc.md](docs/specs/agent-side-tc.md)
- Pull request: [PR 301](https://github.com/Johncoester/cla-portal-demo/pull/301)
- Source: Francis Santos, Nov 16 2026, 3:10 PM ET. Tracker item FF-088.

**Decisions**

- The agents' coordinators are their own roles (Buyer Agent TC and Listing Agent TC). They are not the CLA Title Transaction Coordinator.
- The staff rule stays for a row already saved under the old role name: only an active staff login can be stored as that role. TC-1 takes that name off Add contact. See Transaction coordinator on Add contact (TC-1).
- The Nov 16 file did not add the two roles to the people-role list. That list has to allow them, or Place Order creates the file and does not open it.
- Nov 20 2026, 10:41 AM ET: John reversed "no invite for these two roles" in chat ("yes of course a TC needs an invite"). See TC portal invite (TC-INVITE-1).

---

## CLA staff can send portal invites (STAFF-INVITE-1)

**How it should work.** Any CLA Title employee who can open orders can click Invite to portal (and Resend) and send the invite: Processor, Preprocessor, Sales Person, Sales Team, Transaction Coordinator, Admin, and Super admin. The email always comes from testportal@clatitle.com. The inviter does not need to connect Gmail. Outside users (agents, buyers, sellers, lenders, and an agent's own TC) and HR-only Employee logins still cannot send invites. Who can be invited is unchanged.

**Status: Building.** John Coester, chat, Nov 23 2026, 5:07 PM ET. Tracker item STAFF-INVITE-1. Not Live until this pull request is merged and `supabase/migrations/20261129120000_staff_invite_cla_employees.sql` is applied on TEST.

**What's built**

- The button, the Agent Invites page, and every invite call use the same staff list, including a CLA Transaction Coordinator.
- The database helper `private.can_invite_agents` matches that list.
- The Invite to portal and Agent Invites screens say the email comes from testportal@clatitle.com and that Gmail does not need to be connected.

**What's still missing**

- Live until the pull request is merged and the database file is applied on TEST.
- The database error text on some older invite functions still lists the pre-STAFF-INVITE-1 roles (the check itself uses `can_invite_agents`, so a Transaction Coordinator is allowed).

**Links**

- Spec: [docs/specs/staff-invite.md](docs/specs/staff-invite.md)
- Source: John Coester, chat, Nov 23 2026, 5:07 PM ET. Tracker item STAFF-INVITE-1.

**Decisions**

- "CLA Title employee" here means a staff account that can open orders (`STAFF_ACCOUNT_ROLES`), not an HR-only Employee login.
- This reverses the Nov 4 2026 "No for now" decision that a CLA staff Transaction Coordinator could not send invites.

---

## TC portal invite (TC-INVITE-1)

**How it should work.** An agent's transaction coordinator on a file (Buyer Agent TC or Listing Agent TC) who has no portal login gets Invite to portal on Order Contacts, the same as a buyer, seller or agent. They get the short client login and sign in as an Outside user on that file. No agent profile, brokerage or license form. The email comes from testportal@clatitle.com.

**Status: In progress.** John Coester, chat, Nov 20 2026, 10:41 AM ET, from his screenshot of Order Contacts on MD-26-97260. Tracker item TC-INVITE-1. Pull request: [PR 387](https://github.com/Johncoester/cla-portal-demo/pull/387). Not Live until `supabase/migrations/20261125360000_tc_portal_invite.sql` is applied on TEST.

**What's built**

- Order Contacts shows Invite to portal on a coordinator row with no login. The dialog calls the role Transaction coordinator.
- Share Files can invite a coordinator with no login, the same way.
- The database file lets the portal invite and the Share Files invite accept the two coordinator roles. Everything else in both is unchanged.

**What's still missing**

- Changing a coordinator's email does not send a new invite by itself. That automatic invite still covers buyers, sellers and agents only.
- The invite email does not name the coordinator's role. It greets them and names the property.

**Links**

- Spec: [docs/specs/agent-side-tc.md](docs/specs/agent-side-tc.md) (Portal invite)
- Pull request: [PR 387](https://github.com/Johncoester/cla-portal-demo/pull/387)
- Source: John Coester, chat, Nov 20 2026, 10:41 AM ET. Tracker item TC-INVITE-1.

**Decisions**

- This reverses the FF-088 decision that the agents' coordinators get no invite (John, Nov 20 2026).
- A coordinator gets the short client login, not the agent account.
- STAFF-INVITE-1 (John, Nov 23 2026 5:07 PM ET) lifts the earlier rule that a CLA staff Transaction Coordinator cannot send invites. The TC self-block (PR 372) and the agent links are unchanged.

---

## TC sees what their agent sees (TC-VIS-1)

**How it should work.** A transaction coordinator sees everything their agent sees on the file: the agent's open and closed tasks, commissions and other agent fees. A TC is one person on many files, working with several agents. On a file, the TC acts for that side's agent when they are on the file as that side's coordinator, or when they are linked to the agent.

**Status: In progress.** John Coester, chat, Nov 20 2026 (standing rule) and Nov 21 2026 (TC rules). Tracker item TC-VIS-1. Rule 9 waived by John for this fix, Nov 21 2026, 11:19 AM ET. Not Live until `supabase/migrations/20261126990000_tc_sees_agent_file.sql` is applied on TEST.

**What's built**

- The database treats a coordinator on the file (Buyer Agent TC or Listing Agent TC) like a linked one: the agent's tasks on that side, open and closed, on open and closed files; the agent's answers; filling in and finishing the agent's forms and tasks on the agent's behalf; the agent fees for that side.
- A CLA staff Transaction Coordinator gets the agent fees for the side where they are that side's coordinator, or linked to that side's agent.
- The file Tasks tab: the TC's My Tasks lists the agent's tasks, marked "your agent". The cross-file My Tasks list includes them too.
- The per-file check keeps its plan between calls. Outside users' task lists are about 5 times faster on a local copy.

**What's still missing**

- Assigning a TC to an agent from the admin screen, the TC's contact and the file, both ways, with the TC put on all of the agent's files. That is TC-ASSIGN-1.
- Documents and messages are not part of this change.

**Links**

- Spec: [docs/specs/tc-sees-agent-file.md](docs/specs/tc-sees-agent-file.md)
- Source: John Coester, chat, Nov 20-21 2026. Tracker item TC-VIS-1.

**Decisions**

- Nothing is stored or moved. Only read and permission checks change.
- The other side's agent tasks and fees, and the buyer's and seller's own tasks, stay hidden from the TC.

---

## Assign agents and coordinators (TC-ASSIGN-1)

**Status: In progress.** John Coester, chat, Nov 21 2026 (TC rules). Tracker item TC-ASSIGN-1. Rule 9 waived by John for the TC fixes, Nov 21 2026. Not Live until `supabase/migrations/20261127990000_tc_assign_agents.sql` is applied on TEST.

- An agent and a transaction coordinator are linked from User List > Edit user (either person), from either person's CRM contact record, or within a file (Order Contacts: adding a coordinator next to that side's agent, or an agent next to that side's coordinator).
- One link, both ways. The coordinator then goes on every file that agent is on (open, closed, on hold or cancelled), on the agent's side. Refinances are left out.
- Removing a link takes nobody off a file. A CLA staff login is never linked. A coordinator placed by a link is not linked onward to other agents on that file.
- Spec: [docs/specs/tc-assign-agents.md](docs/specs/tc-assign-agents.md).

## TC portal home is called Dashboard (TC-DASHBOARD-LABEL-1)

**How it should work.** For an outside user (the login a transaction coordinator gets), the left-menu item and the home page are called **Dashboard**, not "My Files". The page is the TC dashboard built in TC-DASHBOARD-1 (PR 402). Only the name changes.

**Status: In review.** John Coester, chat, Nov 22 2026, 1:21 PM ET: "my files should be called Dashboard". Tracker item TC-DASHBOARD-LABEL-1. No database file.

**What's built**

- Menu item, page title, eyebrow and heading say Dashboard for the Outside user role. The route (`#/dashboard`) is unchanged.
- Other roles keep their own names: CLA staff Transaction Coordinator was already Dashboard; agents keep Transactions; clients keep Open Orders (no home page); Processor and Preprocessor keep Work Queue; Sales keep Team Dashboard; admins keep Admin.

**What's still missing**

- Nothing for this item.

**Links**

- Pull request: [PR 408](https://github.com/Johncoester/cla-portal-demo/pull/408)

**Decisions**

- Only the visible name changes; the route and internal ids stay the same (John, Nov 22 2026).

---

## Reuse a contact by email (CONTACT-REUSE-1)

**How it should work.** A person can be on many files. When staff add someone to a file and type an email that is already on a contact, the portal uses that existing person and adds them to the file. It does not show the "another record already uses this email" error, does not create a second contact, and does not change the saved name, phone, or company. This is true for a transaction coordinator and for every other role.

**Status: In progress.** John Coester, chat, Nov 20 2026, 11:33 AM ET, after the error toast when adding TC Portal Jc (tcportaljc@gmail.com) to DC-26-78512. Tracker item CONTACT-REUSE-1. Pull request: [PR 388](https://github.com/Johncoester/cla-portal-demo/pull/388). This is a bug fix, not a new feature, so rule 9 does not block it. Not Live until this is on TEST. No database file.

**What's built**

- Order Contacts → Add contact, and File Overview party buttons, use the existing contact when the typed email already belongs to someone. A short note says that person was already a contact.
- Saving a new contact in the background does the same thing, so Place Order and other add-person screens also reuse the existing record instead of failing.
- Editing a contact and changing its email to one already used still fails in plain words.

**What's still missing**

- Proof on TEST after this is merged. Not Live until then.

**Links**

- Spec: [docs/specs/contact-reuse.md](docs/specs/contact-reuse.md)
- Pull request: [PR 388](https://github.com/Johncoester/cla-portal-demo/pull/388)
- Source: John Coester, chat, Nov 20 2026, 11:33 AM ET. Tracker item CONTACT-REUSE-1.

**Decisions**

- One contact per email stays. The fix is to link that contact to the file, not to allow a second record.
- The saved name, phone, and company are not overwritten when the typed details differ.
- Assigning a TC to agents (admin, contact record, or file) so they automatically appear on every one of those agents' files is a later item, not this fix.

---

## Transaction coordinator on Add contact (TC-1)

**How it should work.** A transaction coordinator is an outside assistant to one or more real estate agents. On a file, that person's side follows the agent they work for. Add contact offers Buyer's transaction coordinator (works for the buyer's agent) and Listing transaction coordinator (works for the listing agent). It does not offer the old role name Transaction Coordinator, which listed only CLA staff. A file that already has someone under that old role still shows them.

**Status: In progress.** Tracker row 365, item TC-1. John Coester, live call Nov 18 2026, 11:27 AM, confirmed 11:35 AM. Wording confirmed 11:37 AM. Pull request: [PR 343](https://github.com/Johncoester/cla-portal-demo/pull/343). Not Live. No database file.

**What's built**

- Order Contacts → Add contact no longer lists Transaction Coordinator. The coordinator choices are Buyer's transaction coordinator: works for the buyer's agent, and Listing transaction coordinator: works for the listing agent.
- The same wording is on Place Order and on Parties when adding or changing a coordinator.
- A person already saved on a file as Transaction Coordinator still appears on Contacts and Parties. Nothing is deleted.

**What's still missing**

- Not on TEST until this pull request is merged. There is no database file to apply.
- Edit order details still has the file-level Transaction Coordinator field. Linking a coordinator from an agent profile, adding them automatically, and a TC contact type are other items.
- What a coordinator can do on a file, matching their agent, is TC-3.

**Links**

- Spec: [docs/specs/tc-1-add-contact.md](docs/specs/tc-1-add-contact.md)
- Pull request: [PR 343](https://github.com/Johncoester/cla-portal-demo/pull/343)
- Source: John Coester, live call Nov 18 2026, 11:27 AM, confirmed 11:35 AM. Tracker row 365, TC-1.

**Decisions**

- A transaction coordinator is an outside assistant to the buyer's agent or the listing agent. TC-1 said that on the choice. TC-5 (tracker row 370) replaces the two choices with one label, Transaction coordinator.
- The old role stays on files that already have it. New people are not given that role from Add contact.

## Transaction coordinator contact type (TC-4)

**How it should work.** A transaction coordinator is an outside assistant who works for one or more real estate agents. On a file they can do what their agent can do. That permission work is TC-3. The contact type itself is separate from the CLA Title staff role named Transaction Coordinator. CLA staff still have no contact type.

**Status: In progress.** Tracker row 368. John Coester, live call Nov 18 2026, 11:27 AM ET, confirmed 11:35 AM ET, clarified 11:37 AM ET. The contact type can be picked, and a new buyer or listing coordinator is saved as that type. Existing contacts keep the type they already have. Pull request: [PR 344](https://github.com/Johncoester/cla-portal-demo/pull/344). Not Live until `supabase/migrations/20261125230000_tc_contact_type.sql` is applied on TEST.

**What's built**

- Contact type lists offer Transaction coordinator. TC-5b takes the "outside, works for agents" words off that label. The note under the list still says this is an outside assistant and not a CLA Title staff role. The choice is on a contact, on Place Order, on the file's Contacts tab, and in the CRM.
- A new person typed as the buyer's or listing transaction coordinator is saved as that type, not as a Realtor. Someone already saved keeps their current type.
- The file's contact list, the user list, and the CRM lists can filter or group by the new type. The coordinator directory lists transaction coordinators separately from agents. Buyers and CLA staff are not in that list.
- The database file adds the type to the contact and lead checks and does not change existing rows. It is not applied on TEST.

**What's still missing**

- Not Live until the database file is applied on TEST. Until then, saving the new type on TEST is refused in plain words.
- Removing the CLA staff Transaction Coordinator role, linking a coordinator to an agent's profile, and adding a coordinator automatically are other items. What the coordinator can do on a file is TC-3.

**Links**

- Spec: [docs/specs/tc-contact-type.md](docs/specs/tc-contact-type.md)
- Pull request: [PR 344](https://github.com/Johncoester/cla-portal-demo/pull/344)
- Source: John Coester, Nov 18 2026, 11:27 AM ET. Tracker row 368.

**Decisions**

- The stored code is `agent_tc`. The words on screen say the person works for real estate agents and is not CLA Title staff.
- Existing contacts are not rewritten. A Realtor who is already on a file stays a Realtor.
- The CLA staff role named Transaction Coordinator is unchanged.

## Transaction coordinators linked to an agent (TC-2)

**How it should work.** A transaction coordinator is an outside assistant to one or more real estate agents, never a CLA Title staff login. On the agent's profile, and on that agent's contact, staff can link one or more coordinators. The agent can do the same on their own profile. One coordinator can be linked to several agents. The list can be added to and removed from. Order Contacts does not offer a Transaction coordinators button.

**Status: Live.** Tracker row 366. John Coester, live call Nov 18 2026, 11:27 AM, confirmed 11:35 AM. `20261125240000_agent_tc_links.sql` is applied on TEST (recorded as `agent_tc_links`, v20261118182129, Nov 18 2026 1:21 PM ET). Corrected Nov 21 2026 (TC-ROADMAP-1): this line said it was not applied.

**What's built**

- My Agent Profile shows Transaction coordinators for the signed-in agent, with add and remove.
- Order Contacts does not show a Transaction coordinators button. Each row still has Invite to portal, Edit, and Remove from order. John Coester, Nov 19 2026, 10:18 AM ET, screenshot of order MD-26-97260: that button did not belong on this list. Tracker row TC-BTN-REMOVE.
- User List, Edit user, shows the same list for a realtor.
- A new person needs a name. A bad email or a partial phone is pointed out, and what was typed stays. A CLA Title staff login is refused. The same person is not linked twice. Removing the link keeps the person and does not take anyone off a file.
- The database file is `supabase/migrations/20261125240000_agent_tc_links.sql`. Who can see a link matches who can see the agent's contact. Removing the Order Contacts button does not change that file. The shell cache stamp for this button removal is 202611248200. Order Contacts is loaded at 202611248100.

**What's still missing**

- Not applied on TEST. Not Live.
- Linking a coordinator does not put them on a file. That is TC-3 (tracker row 367).
- A contact type named Transaction coordinator is TC-4. This list does not add that type.
- A coordinator's login acting as their agent is TC-3.

**Links**

- Spec: [docs/specs/agent-tc-links.md](docs/specs/agent-tc-links.md)
- Source: John Coester, live call Nov 18 2026, 11:27 AM, confirmed 11:35 AM. Tracker row 366. Button removal: John Coester, Nov 19 2026, 10:18 AM ET, screenshot of MD-26-97260 Order Contacts. Tracker row TC-BTN-REMOVE. [PR 371](https://github.com/Johncoester/cla-portal-demo/pull/371).

**Decisions**

- The link is stored on the agent contact, so an agent with no portal login can still have coordinators.
- The agent edits the list on their own profile, because that page is already theirs. Staff who run orders edit it from User List, Edit user. Sales can see the list there and cannot change it, the same as other contact edits.
- Order Contacts does not open the coordinator list. John Coester, Nov 19 2026, 10:18 AM ET: the button made no sense on that list, and he did not ask for it. Invite to portal, Edit, and Remove from order stay on the row.
- A coordinator is any outside contact. CLA Title staff, including the staff role Transaction Coordinator, cannot be linked here.

---

## Coordinator on the agent's file (TC-3)

**How it should work.** When a real estate agent is added as the buyer's agent or the listing agent, each linked transaction coordinator is added on that same side. No one picks buyer or listing for the coordinator. The same coordinator can be on both sides when they assist both agents. Removing the agent does not remove the coordinator. In their own login, on a file where their agent is the buyer's agent or the listing agent, they can do what that agent can do, and a task they finish says they did it on behalf of the agent.

**Status: Live.** Tracker row 367. John Coester, live call Nov 18 2026, 11:27 AM, confirmed 11:35 AM, and 11:37 AM. Built on TC-2 (tracker row 366). The first apply on TEST failed on a syntax error in `private.file_role_of` and rolled back; the corrected file `20261125250000_agent_tc_on_file.sql` is applied on TEST (v20261119021738, Nov 18 2026 9:17 PM ET). Corrected Nov 21 2026 (TC-ROADMAP-1): this line said it was not applied. Since Nov 21, TC-VIS-1 (PR 392) lets a coordinator on the file see and work their agent's tasks and fees, and TC-ASSIGN-1 (PR 394) puts a linked coordinator on all of the agent's files, from either side or from the file.

**What's built**

- Adding the buyer's agent or the listing agent adds each linked coordinator on that side. A coordinator already on that side is not added again. A coordinator for both agents is on both sides.
- Saving a new link adds the coordinator to open purchase files where that agent is already the buyer's agent or the listing agent.
- Removing the agent leaves the coordinator on the file, including a coordinator someone added by hand.
- The coordinator's login is treated as their agent on that file: they see the file, finish the agent's tasks, schedule the settlement, and upload. The task says the coordinator completed it on behalf of the agent.
- The same coordinator is the buyer side on a file where their agent represents the buyer, and the listing side where that agent represents the seller.
- The database file is `supabase/migrations/20261125250000_agent_tc_on_file.sql`. The first copy used `private.outside_roles(pid, d)[1]`, which Postgres rejects. The corrected copy uses `(private.outside_roles(pid, d))[1]`. The rollback already used a column, not that call, so it did not need the same change. No page file changed, so the shell cache stamp stays 202611246000.

**What's still missing**

- Not applied on TEST. Not Live.
- The one-pass document list on the hosted portal still reads the coordinator's own row. A coordinator there sees a file they uploaded and a file marked for everyone. The mock portal already shows them the agent's side.
- A contact type named Transaction coordinator is TC-4.

**Links**

- Spec: [docs/specs/agent-tc-on-file.md](docs/specs/agent-tc-on-file.md)
- Source: John Coester, live call Nov 18 2026, 11:27 AM, confirmed 11:35 AM, and 11:37 AM. Tracker row 367.

**Decisions**

- The coordinator stays when the agent is removed. Staff remove the coordinator from Order Contacts when that person should leave. That way a coordinator added by hand is never dropped because the agent left, and a coordinator added from the link is not dropped either.
- Permission follows the link: the coordinator acts as the agent only while that agent is the buyer's agent or the listing agent on the file.
- The file role list an outside user is added as stays Buyer Agent, Listing Agent, Client-Buyer, and Client-Seller. The coordinator is not added as a second agent. Their login is given the agent's role for that file so the existing checks (tasks, scheduling, upload) apply. Both coordinator sides stay allowed, which the two-role rule would block if those roles were added to that list.

---

## Agents see only their own tasks (FF-101a)
## Transaction coordinator, one choice (TC-5)

**How it should work.** A transaction coordinator is an outside person who works for one or more real estate agents. On a file, their side follows the agent they are linked to. Add contact, Place Order, and Parties offer one choice, labelled exactly Transaction coordinator. There is no Buyer's or Listing prefix and no "works for" sentence. If the person is linked to the buyer's agent, the listing agent, or both on this file, that side is saved. If they are linked to neither, the form asks "Which agent are they linked to?" and lists the file's buyer's agent and listing agent. The stored roles stay the buyer-side and listing-side coordinator roles. Order Contacts and the Parties cards show Transaction coordinator. The agent's name may follow. They do not say "works for".
**How it should work.** On a file, the buyer's agent, the listing agent, and a transaction coordinator acting for them see only the tasks assigned to them. The general **Tasks** button and tab are removed for those people so they cannot open every task on the file. They keep **My Tasks**. Staff keep Tasks and My Tasks as they are today. A coordinator linked to the agent (TC-3) can still see and finish that agent's tasks.
**How it should work.** A transaction coordinator is an outside person who works for one or more real estate agents. On a file, their side follows the agent they are linked to. Add contact, Place Order, and Parties offer one choice, labelled exactly Transaction coordinator. There is no Buyer's or Listing prefix and no "works for" sentence. If the person is linked to the buyer's agent, the listing agent, or both on this file, that side is saved. If they are linked to neither, the form asks "Which agent do they work for?" and lists the file's buyer's agent and listing agent. The stored roles stay the buyer-side and listing-side coordinator roles. Order Contacts and the Parties cards show Transaction coordinator. The agent's name may follow. They do not say "works for".

**Status: In progress.** Tracker row FF-101a. Francis Santos, Nov 18 2026 11 AM meeting notes, confirmed by John Nov 18 2:13 PM ET. Not applied on TEST. Not Live.
**Status: In progress.** Tracker row 370, item TC-5. John Coester, voice call Nov 18 2026, about 1:51 PM ET. Pull request: [PR 350](https://github.com/Johncoester/cla-portal-demo/pull/350). Not Live. No database file.

**What's built**

- The file menu and agent pill tabs drop the general Tasks entry for a buyer agent, listing agent, or coordinator acting as them. My Tasks stays.
- Opening the old Tasks address as an agent still shows only My Tasks.
- The agent overview "outstanding" button opens My Tasks.
- The fake portal and the database file refuse agent reads of other parties' tasks. A coordinator still sees the agent's own tasks and can finish them on the agent's behalf.
- The walkthrough no longer looks for a Client-Buyer row on the buyer agent's tasks page. It checks My Tasks and only that agent's own tasks (E2E-FIX-A).
- The database file is `supabase/migrations/20261125280000_agent_own_tasks.sql` (with rollback). The shell cache stamp is 202611246300.
- Add contact, Place Order, and Parties offer one role, Transaction coordinator.
- The side is taken from the coordinator's links to the agents on that file. Linked to both agents saves both sides.
- If there is no linked agent on the file, a required question lists the file's buyer's agent and listing agent. If the file has neither agent, saving says to add one first. What was typed stays.
- Order Contacts and the Parties cards show Transaction coordinator. The agent's name may follow. A refinance still has no transaction coordinator. The shell cache stamp is 202611246200.

**What's still missing**

- Not applied on TEST. Not Live.
- Completing a client's intake for them from the agent login is not part of this change; agents no longer see those client tasks. The walkthrough check for that is E2E-FIX-A.
- Not on TEST until this pull request is merged. There is no database file to apply.
- Not Live.

**Links**

- Spec: [docs/specs/agent-own-tasks.md](docs/specs/agent-own-tasks.md)
- PR: [#355](https://github.com/Johncoester/cla-portal-demo/pull/355)
- Source: Francis Santos, Nov 18 2026 11 AM meeting notes (Gmail 1a1ef9d3d862da08), confirmed by John Nov 18 2:13 PM ET. Tracker row FF-101a.
- Spec: [docs/specs/tc-5-one-choice.md](docs/specs/tc-5-one-choice.md)
- Pull request: [PR 350](https://github.com/Johncoester/cla-portal-demo/pull/350)
- Source: John Coester, voice call Nov 18 2026, about 1:51 PM ET. Tracker row 370, TC-5.

**Decisions**

- Enforce in the UI first, and tighten the database so an agent cannot read other parties' tasks even outside the menu.
- Staff views are unchanged.
- A TC acting for an agent must still see and complete that agent's tasks (TC-3).
- The words on the choice are exactly Transaction coordinator. The side is not part of the label.
- The side comes from the existing agent links (TC-2) and the same buyer or listing side those links already use (TC-3). Nothing new is stored.
- The follow-up is only the question and the agents on this file. It is required when the side cannot be told from a link.

---

## Buyer agent walkthrough matches My Tasks (E2E-FIX-A)

**How it should work.** The role walkthrough, signed in as the buyer agent, opens Tasks on the test file and sees My Tasks with only that agent's own tasks. It does not see a Client-Buyer row or a way to complete the client's work.

**Status: In progress.** Tracker row E2E-FIX-A (Requests tab, row 391). John Coester, Nov 19 2026. Pull request: [PR 370](https://github.com/Johncoester/cla-portal-demo/pull/370). Not Live. No database file. Nothing on testportal.clatitle.com changes.

**What's built**

- The one walkthrough check in `tests/e2e-roles/specs/agent-complete-invite.spec.js` now looks for My Tasks, the Buyer's Agent tasks list, and only that agent's rows. It fails if a Client-Buyer or Client-Seller row is showing, or if "Fill in for client" or a Complete control for the client's work is on the page.

**What's still missing**

- Not merged. The other failures in Actions run 44513431332 are not part of this change.

**Links**

- Spec: [docs/specs/e2e-fix-a.md](docs/specs/e2e-fix-a.md)
- Pull request: [PR 370](https://github.com/Johncoester/cla-portal-demo/pull/370)
- Source: John Coester, Nov 19 2026. Tracker row E2E-FIX-A. Actions run 44513431332, failing since run 44452846353. FF-101a is [PR 355](https://github.com/Johncoester/cla-portal-demo/pull/355), merge 8b2ce856.

**Decisions**

- The test changed because FF-101a removed client tasks from the agent login on purpose. Completing a client task from that login stays out of scope. The check was not loosened to hide a bug (AGENTS.md rule 5).

---

## Transaction coordinator contact type label (TC-5b)

**How it should work.** The contact type for an outside transaction coordinator reads exactly Transaction coordinator. The dropdown, the outside-user type, and the User List filter use those words and no description. A contact type that is not on the list says to pick Realtor, Lender, Buyer/Seller, or Transaction coordinator. A User List filter saved with the older longer label still finds the same people. When the side cannot be told from a link, the form asks "Which agent are they linked to?" Leaving it blank says "Choose which agent they are linked to."

**Status: In progress.** Tracker row 370, item TC-5b. John Coester, voice call Nov 18 2026, about 1:51 PM ET, the same wording as TC-5. Pull request: [PR 362](https://github.com/Johncoester/cla-portal-demo/pull/362). Not Live. No database file.

**What's built**

- The contact type label is Transaction coordinator on the contact type lists, on an outside user's type, and on the User List filter.
- A bad contact type says: Pick a contact type from the list (Realtor, Lender, Buyer/Seller, or Transaction coordinator).
- A saved User List filter that still says "Transaction coordinator (outside, works for agents)" matches the same outside coordinators. The shell cache stamp is 202611247700.
- Add contact, Place Order, and Parties ask "Which agent are they linked to?" when the side is not known. Leaving it blank says "Choose which agent they are linked to."

**What's still missing**

- Not on TEST until this pull request is merged. There is no database file to apply.
- Not Live.

**Links**

- Spec: [docs/specs/tc-5b-type-label.md](docs/specs/tc-5b-type-label.md)
- Pull request: [PR 362](https://github.com/Johncoester/cla-portal-demo/pull/362)
- Source: John Coester, voice call Nov 18 2026, about 1:51 PM ET. Tracker row 370, TC-5b.

**Decisions**

- The stored code stays `agent_tc`. Only the words on screen change.
- The note under the list, that this is an outside assistant and not a CLA Title staff role, stays. John asked for the label itself to have no description.
- The older filter words are still accepted so a saved filter does not go blank.

---

## A coordinator cannot be the agent (TC-SELF-BLOCK)

**How it should work.** The transaction coordinator on a file is a different person from the agent they sit with. Adding the buyer's agent again as the buyer coordinator, or the listing agent as the listing coordinator, is refused. The same email counts as the same person. Linking an agent to themselves is refused. People already on a file stay there.

**Status: In progress.** Tracker TC-SELF-BLOCK. John Coester, Nov 19 2026, 10:18 AM ET, screenshot of TEST file MD-26-97260. Pull request: [PR 372](https://github.com/Johncoester/cla-portal-demo/pull/372). Updated onto main after [PR 371](https://github.com/Johncoester/cla-portal-demo/pull/371) merged. Not applied on TEST. Not Live.

**What's built**

- Order Contacts, Add contact to this order, refuses that person before anything is saved. The message is: This person is already the Buyer Agent on this order. A transaction coordinator must be a different person. The listing side names Listing Agent. What was typed stays on the form.
- Place Order uses the same check on the Agents step, before Next and before the order is placed. Parties uses it when a transaction coordinator is added.
- A different person is still added. The buyer's agent can still be the listing coordinator when the listing agent is someone else.
- The coordinator list on an agent refuses that agent, including when the typed email is the agent's email: This agent cannot be their own transaction coordinator.
- The database file is `supabase/migrations/20261125340000_tc_self_block.sql`, with a rollback. It refuses new rows only. It does not change or delete existing people. It must be applied on TEST. The link-table guard is installed because TC-2's table is already on TEST. The TC-2 file itself is not rewritten. The shell cache stamp is 202611248300, above PR 371 (202611248100–202611248200) and PR 368 (202611248000).

**What's still missing**

- Not applied on TEST. Not Live.
- A file that already has the agent saved again as the coordinator is left as it is. Removing that row is a separate cleanup.

**Links**

- Spec: [docs/specs/tc-self-block.md](docs/specs/tc-self-block.md)
- Pull request: [PR 372](https://github.com/Johncoester/cla-portal-demo/pull/372)
- Source: John Coester, Nov 19 2026, 10:18 AM ET. Tracker TC-SELF-BLOCK.

**Decisions**

- The check is the agent they would be linked to on that side. The buyer's agent is not blocked from being the listing coordinator for a different listing agent.
- A blank email does not count as the same person.
- The database guard is a before-insert trigger, not a check on existing rows, so a file that already has this mistake can stay until someone removes it. The pull request does not change TEST data.
- FF-118: Edit contact can change that same person from the agent into that side's coordinator. The row being replaced is not counted. A different person who is already the agent is still refused. See [Edit contact from agent to coordinator (FF-118)](#edit-contact-from-agent-to-coordinator-ff-118).

---

## CRM history on a fresh database

**How it should work.** A brand-new database should build the CRM the way TEST did on November 2: the accounts, leads, pipeline, and activities, plus the feature flag. The scratch setup should not create those tables first, or the history file would leave them in the old shape.

**Status: In progress.** John Coester, Nov 15 2026, 5:23 PM ET (t1737u), Nov 16 2026, 10:46 AM ET (t1768u), Nov 16 2026, about 12:24 PM ET, and Nov 16 2026, 3:38 PM ET. Seven history statements match TEST. The clean load and the column comparison both pass. Pull request: [PR 293](https://github.com/Johncoester/cla-portal-demo/pull/293), merged. Nothing is applied to TEST. Not Live.

**What's built**

- Seven exact TEST history statements are in the migration folder, each labeled already applied on TEST: crm, crm_zoho, crm_settings, crm_email_templates, crm_nov3b, crm_calls, and crm_janine_nov3.
- The tables those statements create are no longer created by the scratch precondition. That includes `crm_list_exports`, which crm_calls creates.
- The six lead columns the November 12 check wants are added by those statements: crm_zoho adds crm_city, crm_county, crm_state, modified_at, and role_in_company; crm_settings adds custom.
- crm_calls adds the call and recording columns on activities. Its checksum is `5a567e14be2791c2849b779ffe13e4ff`, the same as TEST.
- The lead duplicate stand-in no longer creates `crm_leads_person_dup`. crm_nov3b creates that trigger. The live function is copied from `20261110040000_crm_person_dup_index.sql` into a hand change that runs just after it. Checksum `618de60d1b35841405a26ed27364ae8e`, the same as TEST.

**What's still missing**

- Nothing in the column list. PR 293 is merged. Nothing is applied to TEST, so it is not Live.

**Links**

- Spec: [docs/specs/crm-history.md](docs/specs/crm-history.md)
- Pull request: [PR 293](https://github.com/Johncoester/cla-portal-demo/pull/293)

**Decisions**

- The new file is named so it runs just before the existing feature-flag file, which is only the flag from this same history row.

---

## Taxes and fees documents (FF-091)

**How it should work.** On Taxes & Fees, the processor adds each document to record, fills in pages, consideration, taxable, and the exemptions that county uses, and calculates the recording fees, recordation tax, and transfer tax. Each line shows who it is paid to and who pays it. The lines land on the charges, the settlement statement, and the Closing Disclosure. A purchase starts with a deed and, when there is a loan, a deed of trust. A refinance starts with a deed of trust and, when there is a payoff, a release.

**Status: In progress.** FF-091. Francis Santos, Nov 16 2026, 3:10 PM ET (message 1a1e5fbfe4183a9f). Not Live. No database file. Not applied on TEST.

**What's built**

- Add document lists Affidavit, Assignment of Mortgage or Lease, Deed, Deed of Trust, Lis Pendens, Power of Attorney, Release of Mortgage, UCC, Lease, and Easement.
- Each document has pages, consideration, and taxable yes or no. Maryland and the District of Columbia ask primary residence, and a purchase asks first-time buyer, because those change the tax. Virginia and Florida do not ask, because they do not change the result. The file's primary residence and first-time buyer answers fill a new worksheet.
- Calculate fees uses the existing CLA calculator, including the full county list from REC-CALC-6 (PR 296, merged). A county without its own rows uses the statewide rates. It does not keep a second rate table. Apply writes the recording fees, the lien certificate, and the transfer and recordation taxes. Title premiums stay as they are. A line changed by hand is kept.
- A document the rate sheet does not price (an affidavit, a UCC, and the other four) is allowed. FF-091a shows Rate Not Set on that line instead of leaving the amount blank.
- Samples checked against the calculator: Baltimore City, Fairfax, the District of Columbia, Miami-Dade, Hillsborough (statewide Florida rates), and a Maryland refinance.

**What's still missing**

- The Qualia question about recording the security instrument at the same time as the deed is not on the rate sheet, so it is not shown.
- The e-recording fee still comes from Calculate fees from CLA rates on the Fee ledger.
- Not checked on TEST. Not Live.

**Links**

- Spec: [docs/specs/taxes-fees-documents.md](docs/specs/taxes-fees-documents.md)
- Source: Francis Santos, Nov 16 2026, 3:10 PM ET, message 1a1e5fbfe4183a9f. Tracker FF-091.

**Decisions**

- Reuse the vendored calculator. Do not copy the rate tables.
- Save the document answers on the calculated fee. No new database file.
- A saved worksheet wins the next time the screen opens, so a deed of trust marked not a principal residence stays that way. The file's answers are the starting point when nothing has been saved.
- Use the county list from REC-CALC-6 (PR 296, merged). A county in Maryland, Virginia, Florida, or the District of Columbia that is not named on a rate row of its own is still calculated, on the statewide rates.
- Baltimore City who-pays, and the order of exemptions then the split, are FF-091b.
- A blank county was treated as a missing address. That is FF-095.

---

## Baltimore City taxes and who pays (FF-091b)

**How it should work.** On Taxes & Fees, the tax is figured first, exemptions come off that total, and then the amount is split. The start is the county's default on the rate sheet. Staff can change Buyer pays, Seller pays, or 50/50 split for the executed contract, except a line the law fixes. That line stays locked and says why. Baltimore City uses the questions the rate sheet can answer: price, loan, pages, taxable, primary residence (the owner-occupied exemption), and the first-time homebuyer exemption.

**Status: In progress.** FF-091b. Francis Santos, Nov 17 2026, 1:55 PM ET (message 1a1eaddb3dcfc5d6) and Nov 17 2026, 3:55 PM ET (message 1a1eb4b8017fcabf). Not Live. No database file. Not applied on TEST.

**What's built**

- Baltimore City amounts follow the vendored rate sheet: transfer tax 1.5% up to $1,000,000 (2.1% above), with the $22,000 owner-occupant exemption only at $249,900 or less; recordation tax $5.00 per $500 up to $1,000,000 ($5.75 above), with the sheet's $22,000 owner-occupant exemption on that row. The exemption comes off before the split.
- The county default is a 50/50 split. A first-time buyer who will live in the home pays no state transfer tax, and Maryland law keeps that line with the seller.
- Staff can change the other taxes for the contract. The choice is saved on the calculated fee.
- A blank primary residence does not take the exemption.

**What's still missing**

- Recording the mortgage at the same time as the deed, and any statutory exemption the rate sheet does not list. Those are not asked. Editable rate sheets are FF-091c.
- Not checked on TEST. Not Live.

**Links**

- Spec: [docs/specs/taxes-fees-baltimore.md](docs/specs/taxes-fees-baltimore.md)
- Source: Francis Santos, Nov 17 2026, 3:55 PM ET, message 1a1eb4b8017fcabf. Tracker FF-091b.

**Decisions**

- Figure the tax, take the exemption off the total, then allocate. Do not take the exemption from one side of a split.
- The jurisdiction default is the rate sheet's Paid By. The contract choice is the control on Taxes & Fees.
- Lock only a line the law fixes, and show the reason. Maryland state transfer tax for a first-time buyer who will live in the home stays with the seller (Tax-Property 13-203).
- No new database file. No editable rate sheet in this change.

---

## Taxes and fees address (FF-095)

**How it should work.** On Taxes & Fees, a file that already has a street, city, and ZIP should not be told to add the property address. Calculate uses the county saved on the file. Baltimore City and Baltimore County stay different. When the county is blank, the ZIP fills it if that ZIP is in the file's state. When the ZIP belongs to another state, the screen says so and does not invent a fee.

**Status: In review.** Tracker FF-095. Francis Santos, email Nov 17 2026, 2:12 PM ET (Gmail message 1a1eaed436b0de49), signed in as Processor 2 on TEST. High, bug. Not Live. No database file.

**What's built**

- The red address message shows only when the street, the city, or the ZIP is missing. A blank county is no longer called a missing address.
- A saved county is used as a name. "Baltimore City" prices Baltimore City. "Baltimore County" prices Baltimore County. ZIP 21223, with the county left blank, is Baltimore City.
- When the city is Baltimore City and there is no ZIP, that city is the county.
- MD-26-97407 (street and ZIP filled, county blank, state Maryland, ZIP 33319) is told that ZIP 33319 is in Broward County, Florida, and to set the state to FL or pick the county. No Maryland fee is invented.
- MD-26-97386 already stores Baltimore City. Calculate still returns the recording fees and the taxes. The totals are not left at $0.00.

**What's still missing**

- The county found from the ZIP is not written back onto the file.
- The state is not changed to match a ZIP from another state.
- Not checked on TEST. Not Live.

**Links**

- Spec: [docs/specs/taxes-fees-address.md](docs/specs/taxes-fees-address.md)
- Source: Francis Santos, Nov 17 2026, 2:12 PM ET, message 1a1eaed436b0de49. Tracker FF-095. The Taxes & Fees screen is FF-091.

**Decisions**

- County stays a name. There is no county id to translate.
- A saved county wins over the ZIP and the city.
- A ZIP in another state is explained. The calculator does not switch the file to that state.
- No database file. Processors can already read the address columns. The rates stay in the vendored calculator.

---

---

## Tax rate sheets by place (FF-091c)

**How it should work.** Each state, county, and city has its own rate sheet. Taxes & Fees still shows Rate Not Set, who pays, and the first-time-buyer exemption the way they work today. The sheet prices the taxes and fees, takes the exemptions off the total, then splits what is left. The sheet supplies the starting split. Staff can change who pays to match the contract, unless the law fixes that line. An Admin can change a rate, an exemption, or a rule without a code change. A blank rate says Rate Not Set, and staff type the fee.

**Status: In progress.** Tracker FF-091c. Francis Santos, Nov 17 2026, 3:55 PM ET (Gmail message 1a1eb4b8017fcabf). Not Live. Database file `supabase/migrations/20261125170000_tax_rate_sheets.sql`. Not applied on TEST.

**What's built**

- Tables for places, rate lines, exemptions, questions, and the default buyer / seller split, with a flag when the law fixes the split. Staff can read. Only an Admin or Super admin can write. Row security enforces it.
- Admin, Tax rates: pick a place and edit the rate, the exemption, the question, and who pays. A blank amount is Rate Not Set.
- Taxes & Fees reads the tables. If they are not on the database yet, the rates already in the portal are the fallback. The screen keeps Rate Not Set, the who-pays buttons, the first-time-buyer exemption, and the aggregate adjustment as a reduction.
- The rates copied in are the ones already in the fee sheet for Maryland (Baltimore City and the counties on that sheet), Virginia, the District of Columbia, and Florida. Nothing was invented.
- Baltimore City, $200,000, owner-occupied: city transfer tax $2,670 and recordation $1,780 after the $22,000 exemption, then split. A first-time buyer pays no state transfer tax; the seller pays $500, and that line stays locked.

**What's still missing**

- Not applied on TEST. Not Live.
- Calvert, Carroll, Frederick, Somerset, and Wicomico have no county transfer tax in the sheet, so there is no line.
- No dollar rate for recording the mortgage at the same time as the deed, and no amount for "other statutory exemptions." Those questions are on the rate sheet. Taxes & Fees does not ask them, because the Live screen does not.
- The contract's split is still chosen on Taxes & Fees. It is not read from a named field on the order.

**Links**

- Spec: [docs/specs/taxes-fees-rate-sheets.md](docs/specs/taxes-fees-rate-sheets.md)
- Source: Francis Santos, Nov 17 2026, 3:55 PM ET, message 1a1eb4b8017fcabf. Tracker FF-091c.

**Decisions**

- Figure the tax, apply the exemption, then split. The $22,000 comes off the whole amount before a 50/50 split.
- Maryland state transfer tax for a first-time buyer who will live there stays with the seller. The "set by law" flag starts on for that line.
- A county keeps the statewide rows for any tax it does not replace.
- Do not apply the database file from this pull request.
- Keep the Live Taxes & Fees screen (Rate Not Set, who pays, first-time buyer) and the aggregate adjustment as a reduction.

---

## Rate Not Set on Taxes & Fees (FF-091a)

**How it should work.** On Taxes & Fees, a document or recording line with no rate in CLA's rates is not left blank. The line says Rate Not Set and staff type the fee. That amount saves, comes back after a reload, counts in the totals, and is marked entered by hand. Calculating again keeps it unless staff choose to replace it.

**Status: In review.** FF-091a. Francis Santos, Nov 17 2026, 1:55 PM ET, reply to the Taxes & Fees check (Gmail message 1a1eaddb3dcfc5d6), confirmed in the same day's recording-fees note (Gmail message 1a1eaed436b0de49, 2:12 PM ET). Pull request: [PR 324](https://github.com/Johncoester/cla-portal-demo/pull/324). Not Live. No database file. Not applied on TEST.

**What's built**

- An affidavit, assignment, lis pendens, UCC, lease, easement, or any other document the rate sheet does not price gets its own line: Recording fee, payee, and Rate Not Set. No amount is invented.
- Staff type the fee on that line. Apply saves it. The charges row says Entered by hand. The amount is in the section total, the settlement statement, and the Closing Disclosure.
- A blank fee is allowed and stays Rate Not Set, so the document is still visible. A value that is not a dollar amount stays on the form and says what to type.
- Calculate fees again keeps a saved hand amount. Replace the amount entered by hand is the choice that lets a new figure take its place. Clearing it returns the line to Rate Not Set.

**What's still missing**

- Not checked on TEST. Not Live.
- Baltimore City buyer, seller, or 50/50 transfer-tax choice is a different request from the same reply. It is not in this change.
- The address and county message on Calculate (FF-095) is a different fix.

**Links**

- Spec: [docs/specs/taxes-fees-rate-not-set.md](docs/specs/taxes-fees-rate-not-set.md)
- Source: Francis Santos, Nov 17 2026, 1:55 PM ET, message 1a1eaddb3dcfc5d6. The 2:12 PM ET note is message 1a1eaed436b0de49. Tracker FF-091a.
- Pull request: [PR 324](https://github.com/Johncoester/cla-portal-demo/pull/324)

**Decisions**

- No new database file. The line is a calculated fee whose rate amount is empty. The typed fee is the amount on the charge, so a later calculation sees it as entered by hand and leaves it.
- The typed fee is saved when Apply is clicked, including when the only change is that fee. Who pays stays as it was when the amount is replaced.

---

## Commission broker fee and payout (FF-101b)

**How it should work.** On the agent's Commission information task, the agent enters a broker fee and sees a read-only Total commission (their Agent fees commission for that side plus the broker fee). They also pick how to be paid: At settlement, FedEx overnight (with a mailing address), or Wire (with bank details). The account number shows last 4 only to people who are not the agent or the processor. Field names are ready for a future agent-profile default; that default is not built yet.

**Status: In progress.** Tracker FF-101b. Francis Santos, Nov 18 2026 11 AM meeting notes; confirmed by John Coester Nov 18 2026, 2:13 PM ET. Pull request: [PR 352](https://github.com/Johncoester/cla-portal-demo/pull/352). Database file `supabase/migrations/20261125290000_commission_broker_payout.sql` — not applied on TEST. Not Live.

**What's built**

- Commission information template v3 adds Broker fee ($), read-only Commission ($) from Agent fees, read-only Total commission, and payout method (At settlement / FedEx overnight / Wire) with the matching address or bank fields.
- Total commission uses the existing Agent fees math: the side's commission amount already includes any additional amount; Total = that amount + broker fee.
- An old page still cannot put a commission amount on this task (AF-8). Open copies move to v3; finished copies keep their version.
- Wire account numbers use the same mask path as seller proceeds (owner and processor full; others last 4).
- Demo adapter and unit tests cover save, total, FedEx/Wire validation, and masking. Cache stamp `202611247800` (above main’s FF-101c `6500`). Notes and `commission_task_guard` keep FF-101c Tasks wording.

**What's still missing**

- Database file not applied on TEST.
- Agent-profile default payout (John emailed Matt Nov 18 11:19 AM; not answered).
- Moving commission UI off File Overview into agent task sections (FF-101c).

**Links**

- Spec: [docs/specs/commission-broker-payout.md](docs/specs/commission-broker-payout.md)
- Source: Francis Nov 18 11 AM notes; John confirmed 2:13 PM ET. Tracker FF-101b.
- Related: Agent fees (AF-8), seller proceeds masking, FF-101c.

**Decisions**

- Commission $ stays in Agent fees (one place). This task shows it read-only and adds broker fee + payout only.
- Payout field keys match a future profile default; the profile default itself waits on Matt.

---

## Commission Paid By (FF-089)

**How it should work.** On Place Order, under Earnest money & agent fees, the listing agent and the selling agent each have Commission Paid By: Buyer, Seller, or Split. Split asks for the buyer's share and the seller's share, and the two amounts must add up to the commission. That commission then shows on the buyer side, the seller side, or both, on the settlement statement and the Closing Disclosure.

**Status: In review.** Tracker row 325 (FF-089). Francis Santos, email Nov 16 2026, 3:10 PM ET, Processor 2, TEST file MD-26-97386. Pull request: [PR 300](https://github.com/Johncoester/cla-portal-demo/pull/300). Not applied to TEST. Not Live.

**What's built**

- Earnest money & agent fees shows Commission Paid By on the listing agent and on the buyer's agent (the selling agent). Buyer, Seller, and Split. Split shows the two shares.
- The choice is saved in the Agent fees records that already exist (`payer`, `split_buyer`, `split_seller`). Accounting, the settlement statement, and CD section H already use those amounts.
- A blank share, a share that is not a number, or two shares that do not add up to the commission stays on the form and says what to fix.
- The Agent fees edit window on the file uses the same label, Commission Paid By.

**What's still missing**

- Not on TEST yet. Not Live.
- A split, or a commission with its own base, is still not rewritten when the sales price changes.

**Links**

- Spec: [docs/specs/commission-paid-by.md](docs/specs/commission-paid-by.md)
- Source: Francis Santos, Nov 16 2026, 3:10 PM ET, msg 1a1e5fbfe4183a9f. Tracker row 325 (FF-089).

**Decisions**

- Paid by was left off the Place Order screen. It was not hidden. PR 285 put Buyer, Seller, and Split on the Agent fees box (a different screen, after the file exists). PR 287 did not change that screen.
- No new columns. The same payer and split amounts are reused. No database file.
## Who can own a CRM record (CRM-OWNER-1)

**How it should work.** On Admin, then User List, then Edit user, an Admin or Super admin can tick **Can own CRM records** for that person. It starts off for everyone, including admins. A ticked person, whatever their role, can be chosen as the owner of a lead, client, company, or deal, in Change owner, and in a spreadsheet import. Someone who is not ticked is not in those lists. A record that already names them still shows their name. Who can open the CRM does not change.

**Status: In progress.** Tracker row CRM-OWNER-1, Requests tab row 315. John Coester asked on Nov 15 2026, 3:11 PM ET, and confirmed it on Nov 16 2026, 10:55 AM ET. Pull request: [PR 306](https://github.com/Johncoester/cla-portal-demo/pull/306). Database file `supabase/migrations/20261124140000_crm_owner_flag.sql`. The column and the guard are on TEST. Saving the tick is not, until CRM-OWNER-1b is applied. Not Live.

**What's built**

- The edit-user checkbox, saved only by an Admin or Super admin. The database refuses anyone else and writes the activity log (who, which user, old value, new value, when).
- Owner lists for leads, clients, companies, deals, Change owner, and the import Owner column use that tick. Existing names stay on the record.
- The save itself needs a separate grant. See CRM-OWNER-1b below.

**What's still missing**

- Apply the CRM-OWNER-1b grant on TEST, then have a Super admin tick a user, save, and reload. Do not mark Live before that. An owner list still needs a person to check it on TEST.

**Links**

- Spec: [docs/specs/crm-owner-flag.md](docs/specs/crm-owner-flag.md)

**Decisions**

- Nobody is turned on by the database file. An admin ticks people after it is applied.
- The tick does not change role access or who can open the CRM.

## Saving "Can own CRM records" (CRM-OWNER-1b)

**How it should work.** On Admin, then User List, then Edit user, an Admin or Super admin ticks **Can own CRM records** and chooses Save. The tick stays on after a reload. Anyone else sees the box locked and cannot change it. The database still refuses that person, and the activity log records a change that is allowed.

**Status: In progress.** Tracker row CRM-OWNER-1b. Janine Santos reported it by email to John on Nov 18 2026, 9:36 AM ET, with a screenshot. She is an active Super admin. The toast was "This was not saved: your login is not allowed to change this." A read-only check on TEST showed `authenticated` can read `profiles.can_own_crm` and cannot update it. The guard trigger was already there. Pull request: [PR 342](https://github.com/Johncoester/cla-portal-demo/pull/342). Database file `supabase/migrations/20261125210000_crm_owner_flag_grant.sql`. Not applied on TEST. Not Live.

**What's built**

- The database grant so a signed-in user may update that one column. The guard trigger is unchanged: only an active Admin or Super admin can change the tick, and the activity log still records who, which user, the old value, and the new value.
- The checkbox on Edit user is unchanged. It stays enabled for an Admin or Super admin.

**What's still missing**

- Apply the grant on TEST. Then sign in as a Super admin, tick the box for a user, save, and reload. The box should stay ticked. Do not mark Live before that.

**Links**

- Spec: [docs/specs/crm-owner-flag.md](docs/specs/crm-owner-flag.md)

**Decisions**

- The earlier database file is not edited. This file only grants the column.
- The shell cache stamp is 202611245200, above main's 202611245100, so a saved copy of the shell is not reused.

## Who can see and change a CRM record (CRM-VIS-1)

**How it should work.** An Admin or a Super admin can see and change every CRM record. Everyone else who can open the CRM can see every lead, client, company, pipeline opportunity, and activity, and can change or archive only the records they own. On a record they do not own, Edit and Archive are greyed out and the page says "Only the owner or an admin can change this record." A mass update, a change of owner, or another bulk action skips those records and says how many were skipped. A new owner must still be someone who can own CRM records.

**Status: In progress.** Janine Santos, the CRM user, confirmed this on Nov 18 2026. Designed by the portal lead. Tracker row CRM-VIS-1. Pull request: [PR 358](https://github.com/Johncoester/cla-portal-demo/pull/358), parenthesis fix [PR 366](https://github.com/Johncoester/cla-portal-demo/pull/366), rollback anchors [PR 367](https://github.com/Johncoester/cla-portal-demo/pull/367). Database file `supabase/migrations/20261125330000_crm_visibility_edit_own.sql` (already applied on TEST). Rollback `supabase/rollbacks/20261125330000_crm_visibility_edit_own.sql`. Not Live.

**What's built**

- Row security on leads, companies, pipeline opportunities, and activities: every CRM user can read them. An update is allowed for an admin, or when the owner column is the signed-in person.
- The same check inside the database functions that write those records, including archive, convert, close task, and client save. Mass update skips rows the person does not own and returns the count.
- Two extra policies on clients. They match only a contact that has a CRM stage, which is how a CRM client is marked. A person on a file is not included. Staff profile ids are looked up once per query. The portal's own contact policies are unchanged.
- The screen greys Edit and Archive and shows the plain note. Bulk actions skip records the person does not own.
- The rollback puts the company list and company detail back by a phrase that appears once. A shorter phrase also sat on the order counts, so the rollback stopped before it changed anything.
- Convert of a lead the sales person owns was still refused. The new client was inserted without an owner and then updated, and the client guard treated that update as a change by someone who is not the owner. Admins were not refused. The fix puts the owner on the insert. A Processor or Preprocessor is still refused, with "You have read-only access to the CRM." Pull request: [PR 607](https://github.com/Johncoester/cla-portal-demo/pull/607). Database file `supabase/migrations/20261210140000_crm_convert_lead_owner.sql`. Rollback `supabase/rollbacks/20261210140000_crm_convert_lead_owner.sql`. Not applied on TEST by this pull request.

**What's still missing**

- Someone signs in as a salesperson, opens a lead they do not own, and checks that Edit and Archive are greyed out, then opens their own lead and saves a change. Do not mark Live before that.

**Links**

- Spec: [docs/specs/crm-visibility.md](docs/specs/crm-visibility.md)
- Before-definitions: [supabase/review/20261125330000_crm_visibility_before.sql](supabase/review/20261125330000_crm_visibility_before.sql)

**Decisions**

- `public.deals` is the shared portal order table. Its policies were read and were not changed. The CRM Deals tab stays on that table.
- Pipeline opportunities are `public.crm_opportunities`. They follow the same owner rule.
- Records are still archived, not erased. Archive is the delete on the screen.
- Cache stamp 202611247100. The convert fix does not change a script. After the read-only change merged, the shell stamp on this branch is main's 202612091250. A Processor or Preprocessor who tries to convert a lead they own is refused with "You have read-only access to the CRM."
- The rollback finds the company-list contacts count and the company-detail contact list, because `private.crm_in_pool(c.id)` also sits on the order counts. The forward file is unchanged.
- Convert does not change `private.contacts_crm_guard` or `private.crm_row_guard`. Those stay at the TEST md5s `fe94e67c6f71a002590aea2be4892f28` and `bf376cb3c0c3a7dba142aa9539ad774b`, so the open read-only file and the deal-task file can still match them.

## CRM owner on the User List (CRM-OWNER-2)

**How it should work.** On Admin, then User List, each person has a **CRM owner** checkbox beside **Admin**. It is the same tick as **Can own CRM records** on Edit user. An Admin or Super admin can turn it on or off from the row, without opening Edit. The Edit checkbox stays, and the two stay in step. Anyone else sees the box locked. A change is written to the activity log the same way as Edit. If the save fails, the box goes back and the message says what to do, in plain words.

**Status: In progress.** Tracker row 369, CRM-OWNER-2. John Coester asked in chat on Nov 18 2026, 11:49 AM ET, with a screenshot of Admin, then User List. Pull request: [PR 348](https://github.com/Johncoester/cla-portal-demo/pull/348). No database file. The column and the update grant from CRM-OWNER-1 and CRM-OWNER-1b are reused. Not Live until an Admin ticks a row on TEST, reloads, and sees the same tick on Edit user.

**What's built**

- A CRM owner checkbox on every User List row, beside Admin. Ticking it saves through the same update as Edit user.
- The Edit user checkbox is unchanged. The row and Edit read and write the same tick.
- Only an Admin or Super admin can change it. A removed person keeps the tick, and the box is locked. The activity log records who, which user, the old value, and the new value.
- A failed save puts the box back and shows a plain message. A database code is not shown.
- On a phone the list scrolls sideways and the box is large enough to tap.

**What's still missing**

- A check on TEST. Do not mark Live before an Admin ticks a row, reloads, and opens Edit for that person.

**Links**

- Spec: [docs/specs/crm-owner-flag.md](docs/specs/crm-owner-flag.md)

**Decisions**

- No new database file. The existing column and the update grant are enough.
- The shell cache stamp is 202611245700, so a saved copy of the User List is not reused.

## CRM custom view user criteria

**How it should work.** On Leads, Clients, Companies, and Deals, New Custom View, Specify Criteria, a field whose value is a person lists every CRM user, the same people as Share this with, Selected users. That includes super admins, admins, and sales reps. Choosing one saves that person's id, and the view shows records whose created-by, modified-by, owner, or last-activity person is that id.

**Status: Merged.** Feedback 30 item 1, confirmed by Janine. Pull request 309 is on main. Not Live until someone checks it on TEST. No database file.

**What's built**

- The criteria value list uses the share-with user list, loaded once. The signed-in person is included, because the filter can be "records I created."
- Created By, Modified By, Last Activity By, and the owner field are offered on Leads, Clients, and Companies. Deals offer Created By, Deal Owner, and Last Activity By.
- The saved value stays the user id. The view matches that id to the record.

**What's still missing**

- A check on TEST. Do not mark Live before that.
- Deals have no Modified By. A deal does not store who last changed the file.
- Clients Created By and Modified By on the hosted list are filled with one extra read of those two ids. If that read is blocked, those two client filters match only when the client list already includes the id. Leads, companies, deal owner, and deal Created By do not need that extra read.

**Links**

- Spec: [docs/specs/crm-view-user-criteria.md](docs/specs/crm-view-user-criteria.md)

**Decisions**

- Reuse the share-with user list. Do not switch the owner pickers on the record forms.
- Keep the stored criterion as the user id.

---

## Custom view name column can move

**How it should work.** On New Custom View and Edit view, Choose Columns, the record name (Lead Name, Client Name, Company Name, Deal Name) stays selected. Drag it like any other selected column, so Client Owner or another column can be first. The list for that view uses the saved order. The name still opens the record. A saved view that never stored a position for the name still shows the name first.

**Status: In progress.** Janine, Feedback 30 item 2, confirmed before this change. No database file. Not Live until this is merged and someone checks it on TEST.

**What's built**

- The name column can be dragged on Leads, Clients, Companies, and Deals, and it cannot be removed.
- The saved order is the order of the list. A missing name position stays first.
- The criteria user list from pull request 309 stays. Both work on the same custom view.

**What's still missing**

- A check on TEST after merge. Do not mark Live before that.

**Links**

- Spec: [docs/specs/crm-view-name-column.md](docs/specs/crm-view-name-column.md)

**Decisions**

- Janine asked to move the name, not to drop it. It stays required and it can sit in any selected position.
- An older view with no stored name position keeps the name first. A view that already stored a position keeps that position.

## New custom view starts with the All list columns

**How it should work.** On Leads, Clients, Companies, and Deals, New Custom View opens with the same columns, in the same order, as All Leads, All Clients, All Companies, or All Deals. A person's own column choice on that All list is the starting point. They can still add, remove, and reorder columns before saving. A view that is already saved keeps its own columns. The record name stays selected, in the place the All list already gave it, or first when the All list is not showing it.

**Status: In progress.** Janine Santos, Feedback 30 follow-up item 2, confirmed by email Nov 19, 2026, 6:30 PM ET. Pull request: [PR 385](https://github.com/Johncoester/cla-portal-demo/pull/385). No database file. Not Live until this is merged and someone checks it on TEST.

**What's built**

- New Custom View for all four lists starts from the All list's columns, including a column choice saved on that login.
- Edit of a saved view still shows that view's columns.
- The name column can still move, and it cannot be removed. A list column the view cannot store, such as Source on Deals, is left out. Companies City on the All list is the City field on the view.

**What's still missing**

- A check on TEST after merge. Do not mark Live before that.
- A column change on the All list that has not been saved to the login yet is not copied if New Custom View is opened in that same moment.

**Links**

- Spec: [docs/specs/crm-new-view-all-columns.md](docs/specs/crm-new-view-all-columns.md)

**Decisions**

- No database file. The All list already stores a person's column choice.
- The All list and New Custom View share one column list, so the two cannot drift.
- The shell cache stamp is 202611249850, above main's 202611249800.

## Custom view columns drag like the All list

**How it should work.** On New Custom View and Edit view, Choose Columns, the selected columns move the same way as Manage columns on All Leads, All Clients, All Companies, and All Deals. Drag a selected column to a new place. The row has the same border and grab cursor as that list. Arrow keys move the focused row one place. Add and remove stay. The record name stays selected and can sit in any place. The order you leave is the order the view saves and the order that view's list shows.

**Status: In progress.** Janine Santos, Feedback 30 follow-up item 3, confirmed by email Nov 19, 2026, 6:30 PM ET ("Yes"). Pull request: [PR 386](https://github.com/Johncoester/cla-portal-demo/pull/386). No database file. Not Live until this is merged and someone checks it on TEST.

**What's built**

- Selected columns on Leads, Clients, Companies, and Deals use the All list's drag row. The up and down arrows are gone.
- Add, remove, and the record-name rule stay. A blank view name does not throw away the order.
- The saved column order is the order the view list shows.

**What's still missing**

- A check on TEST after merge. Do not mark Live before that.

**Links**

- Spec: [docs/specs/crm-view-column-drag.md](docs/specs/crm-view-column-drag.md)

**Decisions**

- Reuse the All list's column row and its drag and arrow-key controls. Do not keep a second set of arrow buttons.
- No database file. The view already stores column order.
- The shell cache stamp is 202611249870, above main's 202611249850.

## Page load retry (LOAD-RETRY-1)

**How it should work.** Opening a page shows "Loading this page." while its files arrive. If GitHub Pages answers 503 for one file, the portal tries that load again. If it still fails, the loading line is replaced with "This page didn't load. Check your connection and try again." and a Reload button. The loading line does not stay on screen.

**Status: In review.** John Coester, Nov 17 2026, from walkthrough runs 44105290718, 44111742709, and 44117024772 on main. Tracker item LOAD-RETRY-1. No database file. Not Live until this is merged and someone checks it on TEST.

**What's built**

- A failed page load, and a failed load of the data connection, is tried again twice, a short pause apart.
- If it still fails, the person sees the plain message and Reload. The technical error is not shown.

**What's still missing**

- A check on TEST after merge. Do not mark Live before that.

**Links**

- Spec: [docs/specs/load-retry.md](docs/specs/load-retry.md)

**Decisions**

- Retry the same address. Chrome loads that file again, including a file nested inside the page. A different address would load a second copy and would not retry the nested file.
- The message tells the person what happened and what to do next. Reload reloads the whole page.
## CRM deal stage choices (Feedback 30 item 3)

**How it should work.** In CRM Deals, Stage offers Opened, Closed, On Hold, and Canceled. The same list is the value dropdown when a custom view filters Deals by Stage. An open order, which the CRM used to call Active, shows as Opened. Cancelled on the order shows as Canceled. The order page still stores Open, Closed, On Hold, and Cancelled. The numbered order step is unchanged.

**Status: In progress.** Janine, Feedback 30 item 3, confirmed before this change. Pull request: [PR 311](https://github.com/Johncoester/cla-portal-demo/pull/311). Database file `supabase/migrations/20261125100000_crm_deal_stage_labels.sql`. Rollback `supabase/rollbacks/20261125100000_crm_deal_stage_labels.sql`. Not applied on TEST. Not Live.

**What's built**

- The four stage choices on the deal record and in the custom view Stage filter.
- Active is read as Opened, including a filter that was saved as Active, before and after the database file.
- Someone who runs orders can change the stage on the CRM deal. That writes the existing order status.

**What's still missing**

- Not on TEST until the portal lead applies the database file. Do not mark Live before that.
- There is no separate Create Deal screen. Place Order still opens a new order, and the CRM shows it as Opened.

**Links**

- Spec: [docs/specs/crm-deal-stage.md](docs/specs/crm-deal-stage.md)

**Decisions**

- The order status column is shared with the rest of the portal, so its stored words stay Open, Closed, On Hold, and Cancelled. The CRM only changes the label.
- The numeric order stage (`deals.stage`) is not a CRM pick list and is not changed.

---

## CRM note edit (Feedback 27 item 1)

**How it should work.** On a Lead, a Client, or a Company, the person who wrote a note, or an admin, can open Edit, fix the words or add to them, and save. The note stays on that same record and shows Edited with the time. Nobody can delete a note. A processor still cannot change notes. A note the CRM wrote (such as Archived) cannot be edited.

**Status: In progress.** Janine, CRM Feedback 27 item 1, confirmed Nov 16 2026. Pull request: [PR 338](https://github.com/Johncoester/cla-portal-demo/pull/338). No database file. Not on TEST until this pull request is merged. Not Live.

**What's built**

- Edit, Save, and Cancel on a note the person wrote, and for an admin on any note a person wrote.
- A failed save keeps what was typed and says what to do. A blank note is refused. The original note stays.
- Edited and the time after a real change. A new note is not marked edited.
- The same notes list is already on Company records, so Edit is there too.

**What's still missing**

- A check on TEST after merge. Do not mark Live before that.
- Edit does not move a note onto another lead, client, or company.
- CRM deal records do not use this notes list.

**Links**

- Spec: [docs/specs/crm-note-edit.md](docs/specs/crm-note-edit.md)

**Decisions**

- No database file. The activity row already allows an update and already stores the edit time.
- Only the author, or an Admin or Super admin, gets Edit. A processor stays read-only. There is no Delete.

---

## CRM note file (Feedback 27 item 2)

**How it should work.** On a Lead, a Client, or a Company, the note box has a paperclip. The person adding a note, or the person editing a note they wrote (or an admin), can choose a file. That file shows on that note, with a link to download it. It does not show in the record's Attachments list. A note still needs words. There is no text formatting and no delete.

**Status: In progress.** Janine, the CRM user, confirmed Nov 16 2026. CRM Feedback 27 item 2. Pull request: [PR 341](https://github.com/Johncoester/cla-portal-demo/pull/341). A database file is included and has not been applied. Not Live until the lead applies it on TEST and someone checks a note there.

**What's built**

- A paperclip on Add Note and on Edit. The chosen file name shows before Save.
- The file is listed on that note, with the size and a download link. Anyone who can see the note can open the file.
- The same file is left out of Attachments.
- Until the database file is applied, the paperclip is hidden and the notes list says attaching a file is not available yet. Adding and editing the words still works.
- The same notes list is on Company records, so the paperclip is there too.

**What's still missing**

- The lead applies `supabase/migrations/20261125200000_crm_note_files.sql` on TEST. Do not mark Live before that, and not before someone checks it.
- A file cannot be removed. Notes and these files are kept.
- If the file is stored and the note row then fails to save, that copy stays in storage and is not shown. The person can choose the file again.
- CRM deal records do not use this notes list.

**Links**

- Spec: [docs/specs/crm-note-files.md](docs/specs/crm-note-files.md)

**Decisions**

- The file uses the existing CRM attachment table. `note_id` marks a note file so the Attachments list, which only reads rows with no `note_id`, cannot show it. The bytes go to the private `crm` bucket under `notes/`.
- Opening the file in storage is allowed only when that person can read the note. Adding a file also requires the right to edit that note (the author, or an admin). Those checks look up the note by its id. They do not add a per-row helper.
- One read of the attachment table covers every note on the record. There is no extra read per note.
- Only the author, or an Admin or Super admin, can add a file to a note that already exists. A processor stays read-only.

---

## CRM import file errors (CRM import fix 2 of 5)

**How it should work.** On Import Leads, Import Clients, and Import Notes for either one, the upload card always says the accepted files (.csv, .xlsx, .xls) and the limits (2 MB, 10,000 rows), and that the file window leaves other types out. A file that is not accepted shows the reason in red on that card, and the reason stays until another file is chosen. The reasons are the wrong type, a file over 2 MB, more than 10,000 rows, an empty or unreadable file, and a missing required column.

**Status: In progress.** CRM import fix 2 of 5. John Coester confirmed Nov 17 2026. Pull request: [PR 315](https://github.com/Johncoester/cla-portal-demo/pull/315). No database file. Not Live until this is merged and someone tries a bad file on TEST.

**What's built**

- The upload card lists .csv, .xlsx, and .xls, 2 MB, and 10,000 rows, and says the file window leaves other types out.
- A refused file stays in red on the card: wrong type, too big, too many rows, empty or unreadable, or a missing Last Name (people) or Note and Email or name (notes).
- That message is not a toast. Choosing another file replaces it. Closing the file window without a file leaves it. A refused file does not replace a file already accepted, and it does not clear a default already picked.

**What's still missing**

- Not on TEST until this is merged and someone checks Import Leads with a PDF and with a good CSV. Do not mark Live before that.
- Role in Company, Relationship Status, and State are still filled from Default values, so those columns are not required in the file.

**Links**

- Spec: [docs/specs/crm-import-file-errors.md](docs/specs/crm-import-file-errors.md)
- [PR 315](https://github.com/Johncoester/cla-portal-demo/pull/315)

**Decisions**

- The limits are the ones already in the import: 2 MB (`2_000_000` bytes) and 10,000 rows.
- The import page is loaded at cache stamp 202611242030, including from the portal shell, so a browser picks up the card.
- Last Name is required on the file for leads and clients. A note file needs a Note column and an Email or a name. Role, Relationship Status, and State can still come from Default values.

---

## CRM import buttons (CRM-IMPORT-1)

**How it should work.** On CRM Leads, Import Leads is the first button and uses the main button style. Import Notes is the quieter button after it. On CRM Clients, Import Clients is first and Import Notes is second. Import Leads opens the lead import. Import Clients opens the client import. Import Notes opens notes for that list. People were opening Import Notes by mistake because that button was first.

**Status: In progress.** Tracker row CRM-IMPORT-1. John Coester confirmed this on Nov 17, 2026 (CRM import fix 1 of 5). Pull request: [PR 312](https://github.com/Johncoester/cla-portal-demo/pull/312). Merged. Not Live until an admin checks Leads and Clients on TEST. No database file.

**What's built**

- On Leads, Import Leads comes first and uses the main button. Import Notes comes after it as the quieter button.
- On Clients, Import Clients comes first the same way, then Import Notes.
- The four addresses stay `#/crm/import/leads`, `#/crm/import/leads/notes`, `#/crm/import/contacts`, and `#/crm/import/contacts/notes`.

**What's still missing**

- A check on TEST. Do not mark Live before that.
- Companies still have no import button.

**Links**

- Spec: [docs/specs/crm-import-buttons.md](docs/specs/crm-import-buttons.md)
- Pull request: [PR 312](https://github.com/Johncoester/cla-portal-demo/pull/312)

**Decisions**

- Import Leads and Import Clients are the main action. Import Notes stays available, after them.
- Only an Admin or Super admin sees the buttons, same as before.

---

## CRM import preview row reasons (CRM-201)

**How it should work.** On Import Leads, Import Clients, and Import Notes, Preview shows one plain sentence and a reason on every row. If the preview call fails, the screen still shows those rows. It does not replace them with one generic failure. Nothing is saved by a preview.

**Status: In progress.** Tracker row CRM-201. John Coester confirmed this on Nov 17 2026 as CRM import fix 5 of 5. Pull request 139 (closed, not merged, Nov 12 2026) was the earlier attempt to stop the preview error from becoming a server error. The lead reported on Nov 17 2026 that `supabase/migrations/20261125110000_crm_import_preview_row_errors.sql` is applied on TEST. Not Live until someone checks a preview there.

**What's built**

- A finished preview returns each row (ready, duplicate, or the reason it needs a fix) and the sentence "Nothing was saved. Each row shows whether it is ready, a duplicate, or what to fix." The preview writes are rolled back inside the call.
- If the preview call fails and the row details are missing, each row that was sent says why, in plain words, and the same kind of sentence is shown above the list. A timeout is retried once, then described in plain words. Rows already checked stay on the screen.
- The import page shows that sentence above the row table.

**What's still missing**

- The lead reported the database file is on TEST. Live still waits for a person to preview a file there. Do not mark Live before that.
- The import page, the shell, and the hosted CRM module load at `202611242290`.

**Links**

- Spec: [docs/specs/crm-import-preview-rows.md](docs/specs/crm-import-preview-rows.md)
- Earlier attempt: [PR 139](https://github.com/Johncoester/cla-portal-demo/pull/139)

**Decisions**

- Return the preview as data instead of raising P0004. A P0004 on one row during a preview is kept on that row. A commit still re-raises it, so one assert still rolls that chunk back.
- Do not add a per-row helper. The chosen lead for a note stays the same. How that lookup runs is the speed follow-up below.

---

## Admin fee Payable by (FF-093)

**How it should work.** On a file, the Admin fee section has Payable by: Buyer, Seller, or Split (Buyer and Seller). The choice is saved on that file and is still there after a reload. Split means the buyer and the seller each pay half. An odd cent goes to the seller. The fee ledger, the settlement statement, and the Closing Disclosure use those same two amounts.

**Status: In review.** Tracker FF-093. Francis Santos, email Nov 17 2026, 1:37 PM ET (Gmail msg 1a1eacd7648484d9). Medium. Pull request: [PR 327](https://github.com/Johncoester/cla-portal-demo/pull/327). Not Live. The database file is not applied on TEST.

**What's built**

- Agent fees, Edit, Admin fee: Payable by with Buyer, Seller, and Split (Buyer and Seller).
- The choice is stored on the file. The next time the file opens, the same choice is selected.
- Split fills half and half. A $395 fee is $197.50 and $197.50. A $10.01 fee is $5.00 and $5.01, and the extra cent is the seller's.
- The fee ledger, the settlement statement, and Closing Disclosure section H put those amounts in the buyer and seller columns.
- A choice that is not one of the three is refused in plain words. The form stays open with what was typed.

**What's still missing**

- Not on TEST until `supabase/migrations/20261125130000_admin_fee_payable_by.sql` is applied there and someone checks a file. Do not mark Live before that.
- Place Order still takes the admin fee amount only. Payable by is on the file.
- Taxes & Fees does not include this admin fee. It is the recording and transfer calculation.

**Links**

- Spec: [docs/specs/admin-fee-payable-by.md](docs/specs/admin-fee-payable-by.md)
- Pull request: [PR 327](https://github.com/Johncoester/cla-portal-demo/pull/327)
- Source: Francis Santos, Nov 17 2026, 1:37 PM ET, message 1a1eacd7648484d9. Tracker FF-093.

**Decisions**

- Split for an admin fee is half and half. It does not ask for two typed amounts. A commission Split still does.
- An odd cent goes to the seller, the same way the recording calculator splits a tax.
- No new columns. The fee row already stores the buyer amount and the seller amount for a split.
- The shell cache stamp is 202611243082. Files this change does not edit keep main's stamps. CRM pages stay at 202611242290.

---

## Accounting Basic Info (FF-094)

**How it should work.** In Accounting, the section that was called Contract Figures is named Basic Info. It shows Sales price, Loan amount, Closing date, Disbursement date, and Source of business. How it was obtained, Source for this figure, Seller credit, the second Earnest money block, Warranty, HOA, Condo, Deferred, and Historical tax are not on that screen. The stored values stay, so other screens that already use them keep working.

**Status: In progress.** Tracker FF-094. Francis Santos, email Nov 17 2026, 1:37 PM ET (Gmail message 1a1eacd7648484d9), item 3. Medium. Pull request: [PR 321](https://github.com/Johncoester/cla-portal-demo/pull/321). Not Live. No database file. Not applied on TEST.

**What's built**

- The Accounting menu and the page heading say Basic Info. The five fields are the order's own figures, the same ones Place Order and Edit order details save. Saving does not open the old contract-term sheet, so a blank box cannot wipe a value that used to be on that sheet.
- Earnest money stays as its own card. The duplicate block at the bottom of the old sheet is gone. Commissions stay as the read-only Agent fees summary. Seller credit stays under Charges, L/N. A refinance has no sales price here.
- Sales, the sales team, and a transaction coordinator can read the form and cannot change it.
- The menu link that also said Basic Info and opened the file overview is now labeled Order overview.

**What's still missing**

- Other Charges has a card for the warranty cap and payer, the HOA and condo name, monthly dues, certificate balance and date, and the deferred amount, schedule, and payee. Those boxes read and write the columns already on the order. Not Live until someone checks Basic Info and Other Charges on TEST. The old transfer-fee figure stays stored and is not on this card.

**Links**

- Spec: [docs/specs/accounting-basic-info.md](docs/specs/accounting-basic-info.md)
- Pull request: [PR 321](https://github.com/Johncoester/cla-portal-demo/pull/321)

**Decisions**

- Remove the extra boxes from the screen only. Do not drop columns.
- Basic Info writes the order. It does not save the hidden contract-term sheet.
- TC Contract info is a different screen and stays as it is. The role walkthrough does not look for the words "Contract figures".

---
## CRM import note match speed

**How it should work.** On Import Notes, Preview still attaches each note to the same lead or client as before. An open person wins over an archived one. If several are open, or none are, the earliest created date wins. The preview should come back quickly when the lead list is large, instead of looking through every lead once per note row.

**Status: In progress.** No separate tracker row. The portal lead approved this as its own pull request on Nov 17 2026, after CRM-201 (PR 314). Not Live until the lead applies `supabase/migrations/20261125120000_crm_import_fast_lead_match.sql` on TEST. This pull request does not apply it.

**What's built**

- A note file matches every email in one pass. The tie-break is unchanged: open first, then the earliest created date. On a local scratch database with 110,000 leads, a 500-row note preview went from about 15 seconds to under half a second.
- An index on the lower-case email, then that same tie-break, for leads and for clients. The migration creates it if it is missing. On TEST it should be built outside a transaction first so writes are not blocked.
- The person duplicate check is unchanged. It already uses the open-email index and the phone index.

**What's still missing**

- Not on TEST until the lead applies the database file. Do not mark Live before that.
- A people preview still inserts one person at a time. This change does not make that path set-based.

**Links**

- Spec: [docs/specs/crm-import-fast-lead-match.md](docs/specs/crm-import-fast-lead-match.md)
- Builds on: [docs/specs/crm-import-preview-rows.md](docs/specs/crm-import-preview-rows.md)

**Decisions**

- Keep the chosen person exactly the same. Do not add a per-row helper. Do not change policies on deals, tasks, or profiles.
- Do not build the index with CONCURRENTLY inside the migration file. That statement cannot run inside a transaction. The file tells the lead to build it concurrently first, then run the file.

## Salespeople on Place Order (FF-092)

**How it should work.** On Place Order, Team & Notes, "Salespeople on this order" is a search box. Type a name or a role, pick one or more people, and each chosen person shows as a chip with Remove. The order saves the same salesperson ids as the old checkbox list. FF-092a later limited that list to Sales Person and Sales Team.

**Status: In review.** Tracker item FF-092 (Medium). Francis Santos, Nov 17 2026, 1:37 PM ET (Gmail message 1a1eacd7648484d9). Pull request: [PR 322](https://github.com/Johncoester/cla-portal-demo/pull/322). No database file. Not Live until someone checks it on TEST.

**What's built**

- The checkbox list is a search box. Arrow keys, Enter, and a click pick a person. Chosen people are chips. Remove takes one person off.
- A name that is not on the list says to try another name. If this login has no salespeople, the box says none are available.
- Add new user still adds an existing active salesperson, and a new salesperson login is still created in HR. Only an Admin sees that role.
- A draft in this browser keeps every chosen person.

**What's still missing**

- Not checked on TEST yet. Do not mark Live before that.
- The Users page still links a client to salespeople with checkboxes. That screen was not part of this request.

**Links**

- Spec: [docs/specs/place-order-salespeople.md](docs/specs/place-order-salespeople.md)
- Pull request: [PR 322](https://github.com/Johncoester/cla-portal-demo/pull/322)

**Decisions**

- No database change. The saved field is still salesIds.
- FF-092 shipped the search list as every active staff login, the same people the checkbox list showed. FF-092a narrows that list. See the next section.

## Salespeople list is Sales Person and Sales Team (FF-092a)

**How it should work.** "Salespeople on this order" and Add a salesperson on a file list only users whose role is Sales Person or Sales Team. A salesperson already saved on a file still shows on that file. Task Builder still names a person already saved on a flow.

**Status: In review.** Tracker item FF-092a, a follow-up to FF-092. Janine, written answer Nov 17 2026, 6:26 PM ET. Pull request: [PR 335](https://github.com/Johncoester/cla-portal-demo/pull/335). No database file. Not Live until someone checks it on TEST.

**What's built**

- Place Order and both file pages offer only Sales Person and Sales Team in the salesperson list.
- A person already saved on a file still shows by name, and can still be removed.
- Task Builder keeps the name of a salesperson already saved on a flow when that person is no longer in the list.
- Saving still accepts an active staff login, or a user who can own CRM records. The CRM owner lists are unchanged.

**What's still missing**

- Not checked on TEST yet. Do not mark Live before that.

**Links**

- Spec: [docs/specs/place-order-sales-roles.md](docs/specs/place-order-sales-roles.md)
- Follows: [docs/specs/place-order-salespeople.md](docs/specs/place-order-salespeople.md)

**Decisions**

- No database change. The saved field is still salesIds. The database still accepts any active staff login as a salesperson.
- The list uses the role strings Sales Person and Sales Team.

## Place Order walkthrough picks a real salesperson (E2E-FIX-B)

**How it should work.** The Place Order walkthrough, signed in as the non-demo E2E Processor, searches Team & Notes for a salesperson who is not a demo user. A name that is not a person still says no match. The file-number prefix checks stay as they are.

**Status: In progress.** Tracker row E2E-FIX-B (Requests tab, row 390). John, Nov 19 2026. Pull request: [PR 369](https://github.com/Johncoester/cla-portal-demo/pull/369). No database file. Not Live. Nothing on testportal.clatitle.com changes.

**What's built**

- On TEST the walkthrough searches E2E Salesperson, checks that name on the chip, and checks that one salesperson id is saved.
- A nonsense name still shows "No match."
- The fake-data run still searches Sam Salesperson, the sample salesperson, who is not a demo user.

**What's still missing**

- Not merged. Do not mark Live. There is no database file, and the walkthrough has not been run again on TEST.
- The file-number prefix checks were not reached in recent runs, because the walkthrough stopped on the old name. This change does not prove those checks.

**Links**

- Spec: [docs/specs/e2e-fix-b.md](docs/specs/e2e-fix-b.md)
- Pull request: [PR 369](https://github.com/Johncoester/cla-portal-demo/pull/369)
- Evidence: Actions run [44513431332](https://github.com/Johncoester/cla-portal-demo/actions/runs/44513431332), failing since run [44163727716](https://github.com/Johncoester/cla-portal-demo/actions/runs/44163727716) after FF-092 ([PR 322](https://github.com/Johncoester/cla-portal-demo/pull/322), commit 8dbc9be1).

**Decisions**

- The test used a demo-only name. Sam Demo is hidden from the non-demo processor on purpose. The TEST search is E2E Salesperson. The portal code is unchanged (rule 5).

---

## Aggregate adjustment (FF-096)

**How it should work.** On Escrow, line 08 Aggregate adjustment, an amount typed as -$1,200, ($1,200), or $1,200 comes off the section total. It also comes off the borrower's totals, the Closing Disclosure, the settlement statement, and the fee ledger.

**Status: In progress.** FF-096. Francis Santos, email Nov 17 2026, 2:20 PM ET (Gmail message 1a1eaf4ac2ad6496), Processor 2 on TEST. Not Live. No database file. Not applied on TEST.

**What's built**

- Escrow line 08 accepts a minus sign, parentheses, or a dollar amount. The line is stored as a positive borrower charge that lowers the total.
- Homeowner's insurance $1,368.00 plus property taxes $3,568.00 minus an aggregate adjustment of $1,200.00 totals $3,736.00. The same $1,200.00 comes off the borrower's debits, cash to close, the Closing Disclosure, and the settlement statement.
- A blank amount or $0.00 clears the adjustment. A value that is not an amount stays on the screen and says how to type it.
- Saving the description first and the amount second still lowers the total. That second save used to add the $1,200.00.

**What's still missing**

- Not checked on TEST. Do not mark Live before someone saves -$1,200 on Escrow line 08 and sees the total go down. The line already saved on TEST stays as it is until it is saved again.
- Other fee lines still do not take a minus sign.

**Links**

- Spec: [docs/specs/aggregate-adjustment.md](docs/specs/aggregate-adjustment.md)

**Decisions**

- No database file. The line was already allowed to lower the total. The save was not marking it that way.
- A positive amount on line 08 lowers the total too. That is the line for the aggregate adjustment.

## Settlement and disbursement dates on File Overview (FF-097)

**How it should work.** At the top of a file, next to the settlement date, staff who can edit the file can change that date and the disbursement date. The settlement date saves on the file, stays after a reload, and is the date tasks, Scheduling Details, Accounting, and prorations already use. Agents, buyers, and sellers see the dates and cannot change them. A buyer's "+ Propose a closing time" still does not write the file date.

**Status: In progress.** Tracker FF-097. Francis Santos, Nov 17 2026, 2:31 PM ET (Gmail message 1a1eafe6e1a32dde), signed in as Processor 2. Pull request: [PR 328](https://github.com/Johncoester/cla-portal-demo/pull/328). No database file. Not Live until someone checks it on TEST.

**What's built**

- The file header shows Settlement date and Disbursement date side by side. A processor, a pre-processor, or an admin gets a date field. Other roles, and demo view, see text.
- Saving writes the existing closing date and disbursement date. A blank disbursement date stays automatic.
- Tasks, Scheduling Details, Accounting, and prorations read that same closing date.

**What's still missing**

- Not checked on TEST yet. Do not mark Live before that.
- John's later change, locking the file date when a buyer proposes a closing time, is not built here.

**Links**

- Spec: [docs/specs/file-overview-dates.md](docs/specs/file-overview-dates.md)
- Pull request: [PR 328](https://github.com/Johncoester/cla-portal-demo/pull/328)

**Decisions**

- No database change. TEST already lets staff who can edit the file update `closing_date`. The scheduling guard does not block that column.
- The disbursement date uses the existing column. Blank means the automatic date.

## File Overview layout (FF-105)

**How it should work.** On the staff File Overview, the blue tasks bar stays above a row of four boxes (Transaction Type, Open Date, Close Date, Purchase Price) and a Closing Team row. Each Closing Team card shows initials, the person's name, then the role: Processor, Transaction Coordinator, Licensed Settlement Agent, and Sales Person. A missing person leaves the name blank. Parties is one compact list in the picture's order: Buyer, Seller, Lender, Loan Officer (only when that name is already on the lender contact), Selling Agency, Selling Agent, Selling Agent TC, Listing Agency, Listing Agent, Listing Agent TC, Title Abstractor, and Underwriter. Processor, Title Company, the sales rep, Preprocessor, and anyone else already on the file stay under that list. Call, Email, copy, Source of business, All contacts, Notes, Automation, and Configuration stay. Closer stays Closer. Buyers, sellers, and agents do not get this staff layout.

**Status: In progress.** Tracker FF-105. Francis Santos, email Nov 19 2026, 12:23 PM ET ("File Overview – UI Layout Rearrangement Only"), image Order Parties Updated.png. She confirmed the layout on Nov 19 2026, 2:35 PM ET (Gmail 1a1f54e71ce7e8b6). Pull request: [PR 375](https://github.com/Johncoester/cla-portal-demo/pull/375). No database file. Not Live until someone checks it on TEST.

**What's built**

- Staff File Overview shows the four boxes (value, then the label) and the Closing Team cards (initials, name, then the role).
- Parties follows the picture's order and labels. Selling Agent and Title Abstractor are display words. The stored roles stay Buyer Agent, Buyer Agent TC, Listing Agent TC, and Abstractor. FF-119 lengthens the coordinator titles to Selling Agent Transaction Coordinator and Listing Agent Transaction Coordinator.
- A Loan Officer row appears only when the lender contact is already a loan officer.
- Processor, Title Company, sales rep, Preprocessor, Notes, Automation, and the existing buttons stay.

**What's still missing**

- Not checked on TEST yet. Do not mark Live before that.
- Licensed Settlement Agent has no saved field, so the card title shows and the name stays blank. Closer is unchanged.
- The staff tracker shows "Wire/Cash to Close Acknowledge" and "Funding Auth". Reports and the database still use the old stage names.

**Links**

- Spec: [docs/specs/file-overview-layout.md](docs/specs/file-overview-layout.md)
- Pull request: [PR 375](https://github.com/Johncoester/cla-portal-demo/pull/375)

**Decisions**

- Layout only. No new database column and no removed field.
- Licensed Settlement Agent is not the Closer.
- A blank name means nobody is assigned. The role title stays.
- More than one salesperson means more than one Sales Person card.


## Preprocessor on the Closing Team card (FF-106 / FF-106b / FF-106c)

**How it should work.** On the staff File Overview, the Closing Team slot that was labelled Transaction Coordinator is the CLA preprocessor slot. The label reads Preprocessor and shows the assigned CLA Preprocessor's name, whether staff set them in Edit order details or added them as a Preprocessor in Order Contacts. If none is assigned, the name is blank and the role title stays Preprocessor. An agent's own Transaction Coordinator role and link stay unchanged and do not appear in this slot.

**Status: Building.** Tracker FF-106c. Francis Santos retest failed Nov 23 2026, 4:17 PM ET (Gmail 1a20a453c50c3fd5) on DC-26-78512: Ellen Ahern was assigned as Preprocessor but her name did not show. Source: Francis retest 4:17 PM. Pull request pending. No database file.

**What's built**

- Closing Team cards are Processor, Preprocessor, Licensed Settlement Agent, and Sales Person.
- The name comes from `preprocessorUserId` when set, otherwise from a deal participant with role Preprocessor.
- Buyer Agent TC, Listing Agent TC, and Transaction Coordinator participants are not used for this card.

**What's still missing**

- Not merged or checked on TEST yet. Do not mark Live before that.

**Links**

- Spec: [docs/specs/ff-106-closing-team-preprocessor.md](docs/specs/ff-106-closing-team-preprocessor.md)
- Related layout: [docs/specs/file-overview-layout.md](docs/specs/file-overview-layout.md)

**Decisions**

- FF-106c does not write `preprocessor_user_id` when a Preprocessor is added only as a contact. It reads both assignment places for display.
- Ellen Ahern's TEST role is unchanged.

## File reports in the CRM report builder (RPT)

**How it should work.** Reports on files are built in the CRM's report builder, on the Deals report type (a Deal is a portal file). John's daily pre-closing report is the first target: processor, order number, open and close dates, the source of business with a contact, company, cell and email, key task dates, county, address, and each agent with a name, cell and email. Reports can then be emailed on a schedule. One report builder, not two.

**Status: In progress.** John Coester, Nov 22 2026 ("check where the reporting in the CRM is at, maybe it would be easier just to report it from there", then "Do all 3"), assigned to Claude. Three pull requests, one at a time.

**What's built**

- RPT-1 ([PR 407](https://github.com/Johncoester/cla-portal-demo/pull/407), built by Claude, merged a85ff113 on Nov 22 2026 at 1:44 PM ET). A Deals report offers 23 more columns: State, Zip Code, Contract Date, File Step, Processor, Pre-processor, Transaction Coordinator, Closer, Buyer, Seller, Source of Business with its contact, company, phone and email, and the Buyer Agent and Listing Agent each with company, phone and email. They can be shown, filtered, sorted and grouped like any other column. The phone is the mobile when there is one. They are on reports only; the Deals list and its column picker are unchanged. A person sees the same files in a report as on the Deals list. Database file `20261129010000_crm_deal_report_fields.sql` was applied on TEST as v20261122184434.
- RPT-1-SEC ([PR 420](https://github.com/Johncoester/cla-portal-demo/pull/420), merged 134d28cc on Nov 23 2026 at 12:17 PM ET). The RPT-1 function was SECURITY DEFINER and `crm_deal_visible` does not separate demo accounts from real files, so a demo Processor could read buyer and seller names and agent and source phones and emails on real files. This keeps `crm_deal_report_fields()` SECURITY DEFINER (INVOKER was too slow), joins `private.crm_visible_deal_ids()` (caller scope once, demo/real files separated), and filters `c.is_demo = private.viewer_is_demo()` on every contacts join. Database file `20261129060000_crm_deal_report_fields_sec.sql` was applied on TEST as v20261123171848. A demo Processor gets 0 real-file rows; a real Processor's real-file output is unchanged.
- RPT-2 ([PR 419](https://github.com/Johncoester/cla-portal-demo/pull/419), built by Claude, merged Nov 23 2026). Every task name in use on a file gives a Deals report two date columns: "Task: <name>: Due Date" and "Task: <name>: Completed Date". They can be shown, filtered, sorted and grouped, so a report can list files where clear to close is due and not done. When a file has the same task twice, Due Date is the earliest and Completed Date is filled only when all of them are done. Cancelled tasks are not counted. The tasks are read only when a report uses a task column. Database file `20261129100000_crm_deal_report_tasks.sql` adds one read-only function that returns task names, dates and status. The function is SECURITY INVOKER (no new GRANT on `public.tasks`) and joins `private.crm_visible_deal_ids()`, so a demo Processor gets no tasks from real files; disabled and retired template rules stay with the existing tasks policies. A test checks that a demo Processor gets 0 tasks from real files. Not Live until that file is applied and a report is checked on TEST.

**What's still missing**

- A report loads every task of every file the person can see and works the dates out in the browser, the same way CRM reports already load their rows. That is fine on TEST. Before real volume, the filtering should move to the database.
- RPT-3a (built by Claude, [PR 424](https://github.com/Johncoester/cla-portal-demo/pull/424), not merged). John, Nov 22 2026: "Processors should be able to build their own reports." A Processor or Preprocessor is read-only in the CRM. They can now create, save, change, clone and retire reports in their own folder. They cannot save into a shared folder, change someone else's report, share, export or send a report by email. On the hosted site everyone with the CRM now has a "My reports" folder (it was missing there, so the Report Details box had no own folder to offer). Database file `20261130013000_crm_reports_own_folder.sql` changes who may save and change a report (own folder only for read-only roles); who can see a report is unchanged. Not Live until that file is applied and a Processor saves a report on TEST.
- RPT-3b (next, Claude): a schedule on a saved report. John's rules, Nov 22 2026: only an Admin or Super admin sets up or changes a schedule; it can send to any email address; the full list of recipients always shows on the scheduled report.
- RPT-3c (after 3b, Claude): the job that builds the report at the scheduled time and queues the email. Open question for John: portal emails made by the system wait in the outbox on TEST and nothing sends them yet, so a scheduled report would wait there too until the portal has a sender.
- Reports live inside the CRM, so only people with CRM access can open them. A processor's own pre-closing list is not reachable from the portal side yet.
- The Lender column on a Deals report is blank on TEST unless the file columns are loaded (the hosted Deals row has no lender name). RPT-1 fills it on reports.

## CRM report grouping without fiscal buckets

**How it should work.** On a CRM report and on a CRM chart, date grouping offers By Day, By Calendar Week, By Month, By Quarter, and By Year. By Fiscal Week, By Fiscal Quarter, and By Fiscal Year are not in the list. A report or chart already saved with one of those opens as the matching calendar grouping: fiscal week as week, fiscal quarter as quarter, and fiscal year as year. It does not show an error.

**Status: In progress.** Janine Santos said "We can remove fiscal for now." Pull request: [PR 333](https://github.com/Johncoester/cla-portal-demo/pull/333). No database file. Not Live until someone checks a report and a chart on TEST.

**What's built**

- The grouping list on reports and charts no longer includes the three fiscal choices.
- Opening a saved report or chart that still has one of those codes uses the matching calendar grouping.
- Saving a report or chart that still sends one of those codes stores the calendar grouping.
- Date filters say Previous Year, Current Year, and Next Year. A saved filter or view that still uses the old FY choice loads as that year choice.

**What's still missing**

- Not checked on TEST yet. Do not mark Live before that.
- This Year stays on the date list. It covers the same calendar year as Current Year.

**Links**

- Spec: [docs/specs/crm-report-grouping.md](docs/specs/crm-report-grouping.md)
- Pull request: [PR 333](https://github.com/Johncoester/cla-portal-demo/pull/333)

**Decisions**

- No database change. Old saved values stay stored and are read as the calendar grouping.
- The closing-cost calculator's Maryland property-tax note is not a CRM screen and is unchanged.

---

## CRM Home My Tasks (Feedback 29 item 4)

**How it should work.** On CRM Home, every task view (Open, Overdue, Closed, Today + Overdue, and the rest of that menu) shows only tasks assigned to the person who is signed in. An admin sees only their own tasks here too. Admins will later get separate Tasks, Meetings, and Calls modules. Those are not part of this change.

**Status: In progress.** Janine confirmed this on Nov 16 2026, CRM Feedback 29 item 4. Pull request: [PR 336](https://github.com/Johncoester/cla-portal-demo/pull/336). No database file. Not Live until someone checks CRM Home on TEST.

**What's built**

- CRM Home asks for tasks assigned to the signed-in person. The owner filter is on that read, on the owner column that is already indexed.
- Every choice in the Home task menu uses that list, so each one is only that person's tasks.
- Previous and Next on a task opened from Home stay on that person's tasks when the browser has not kept the list order.
- Dashboards that list every visible task are unchanged.
- CRM Home starts the task, lead, and opportunity lists while the owners and settings load. Editing a task on Home updates that row without reloading the page. Closing a task still reloads the page, because the next occurrence has to be read.
- Home asks for this person's open tasks first, up to 50, then older completed tasks, and offers Show more. The Tasks tab lists every task this person can see, 50 at a time, in due-date order with the task id breaking a tie. Show more continues after the last row. Open, Completed, and All are read from the server. Sorting a column rearranges only the rows already loaded. A person who can see few deals no longer waits while the list walks every hidden deal task. Someone who can see many deals, including a Preprocessor granted all deals, keeps the early stop. One deal's activities stay a per-row check. A note save does not wait on a fresh sign-in check or a cold staff list.

**What's still missing**

- Not checked on TEST yet. Do not mark Live before that.
- Separate Tasks, Meetings, and Calls modules for admins are not built.

**Links**

- Spec: [docs/specs/crm-home-my-tasks.md](docs/specs/crm-home-my-tasks.md)
- Pull request: [PR 336](https://github.com/Johncoester/cla-portal-demo/pull/336)
- Home list overlap and editing a task without a reload: [PR 519](https://github.com/Johncoester/cla-portal-demo/pull/519)
- Home under a second, and the all-tasks page: [PR 520](https://github.com/Johncoester/cla-portal-demo/pull/520). Database file `supabase/migrations/20261203080000_crm_home_task_list.sql` is on TEST as version 20261203092732. Not Live until the requester checks it.
- All Tasks pages of 50, the low-visibility list, and the cold Home / note-save wait: [PR 521](https://github.com/Johncoester/cla-portal-demo/pull/521). Database file `supabase/migrations/20261203100000_crm_all_tasks_page.sql` is not applied. Not Live.

**Decisions**

- No database change. The existing owner index is enough.
- The filter is the same for every CRM user, including an admin and a processor.
- Reports and dashboards still load the tasks that person is allowed to see. Only the Home task list is limited to the assignee.

## CRM record shortcuts (Feedback 28 item 3, updated by Feedback 36)

**How it should work.** On a Lead, Client, Deal, or Company, the left panel lists only that record's own shortcuts, and only when the section is already on the page: Notes, Deals, Open Activities, Closed Activities, Emails, Attachments. A click moves down the page to that section. Every shortcut shows the count already in that section, including zero, as Notes (1) or Attachments (0). Open Activities counts tasks, meetings, and calls together. Deals uses the order count already listed. On a wide screen the panel stays put while the record scrolls. On a narrow screen the shortcuts wrap across the top. The module links (Clients, Leads, Deals, Tasks, Meetings, Calls) are top tabs. See the next section.

**Status: In progress.** Janine, CRM Feedback 28 item 3, confirmed Nov 16 2026. The first panel was [PR 337](https://github.com/Johncoester/cla-portal-demo/pull/337), merged as 3212c332. The Nov 18 order is [PR 360](https://github.com/Johncoester/cla-portal-demo/pull/360). Call on a deal opened the Calls list in [PR 368](https://github.com/Johncoester/cla-portal-demo/pull/368). Feedback 36 (Janine, Nov 20 2026, 12:40 PM ET, tracker F36 row 416) moves the modules off this panel. No database file. Not Live until someone checks a record on TEST.

**What's built**

- The panel on Lead, Client, Company, and Deal records.
- Notes, Open Activities, Closed Activities, Emails, and Attachments, only when that section is on the page.
- Deals, only when the record already lists orders (a client or a company). It jumps to that list. The orders card still says Orders in the portal.
- A lead has no orders list, so Deals is not on a lead.
- A deal (JN-CRM-DEAL-SHORTCUTS-1, tracker row 546) lists Notes, Open Activities, Closed Activities, Emails, and Attachments. There is no Deals shortcut on a deal. Notes, tasks, meetings, calls, and files save on that deal, the same way they do on a client. Database file `supabase/migrations/20261203013000_crm_deal_related.sql` is on TEST as version 20261203034949. Invited meetings on a deal return that deal's meetings, or an empty list when the caller cannot see the deal. Follow-up file `supabase/migrations/20261203050000_crm_deal_page_open.sql` is on TEST as version 20261203044721. A demo account sees only demo deals, and a real account sees only real deals (`supabase/migrations/20261203060000_crm_deal_demo_split.sql`, on TEST as version 20261203052536). Adding a note or saving a task updates that list on the page. It does not reload the whole deal. A failed note comes back into the box and leaves the list. A file on a note, closing a task, a meeting, and an email log still reload the deal. CRM Home starts its lists while the page shell loads, and editing a task on Home updates that list without reloading the page. Closing a task on Home still reloads, because the next occurrence has to be read. No new database file.
- Every shortcut shows the count already in that section, including (0). Notes, Open Activities, Closed Activities, Emails, and Attachments use the number in the section heading. Open Activities is tasks, meetings, and calls together. Deals uses the order count already listed ("2 order(s)"). A long list shows the real number. Adding or removing a note, activity, email, or file on the page updates the count. The panel still does not ask for anything of its own. JN-CRM-DEAL-SHORTCUT-COUNTS, tracker row 558. Janine Santos confirmed this on Dec 4 2026. On her deal MD-26-97550 the shortcuts show Notes (1) and Open Activities (1). No database file.
- The lists of leads, clients, companies, and deals do not get the panel.
- The panel does not load anything extra.
- Clients, Leads, Task, Meeting, and Call are no longer on this panel.

**What's still missing**

- Not checked on TEST yet. Do not mark Live before that.
- The orders card still says Orders in the portal. The shortcut that jumps there says Deals.
- There is no Meetings list. That tab stays grey "Coming soon". The Calls list has no way to show only one deal's calls.

**Links**

- Spec: [docs/specs/crm-record-shortcuts.md](docs/specs/crm-record-shortcuts.md)
- Module tabs: [docs/specs/crm-module-tabs.md](docs/specs/crm-module-tabs.md)
- First panel: [PR 337](https://github.com/Johncoester/cla-portal-demo/pull/337)
- Order change: [PR 360](https://github.com/Johncoester/cla-portal-demo/pull/360)
- Call opens the Calls list: [PR 368](https://github.com/Johncoester/cla-portal-demo/pull/368)
- Modules moved to the top tabs: [PR 404](https://github.com/Johncoester/cla-portal-demo/pull/404)
- Deal shortcuts (JN-CRM-DEAL-SHORTCUTS-1, row 546): [PR 511](https://github.com/Johncoester/cla-portal-demo/pull/511). Database file `supabase/migrations/20261203013000_crm_deal_related.sql` is on TEST as version 20261203034949. The follow-up for the meetings error and the slow note and task save is [PR 517](https://github.com/Johncoester/cla-portal-demo/pull/517), merged as f926a9d3. Its database file `supabase/migrations/20261203050000_crm_deal_page_open.sql` is on TEST as version 20261203044721. A demo account sees only demo deals, and a real account sees only real deals. That is [PR 518](https://github.com/Johncoester/cla-portal-demo/pull/518), database file `supabase/migrations/20261203060000_crm_deal_demo_split.sql`, on TEST as version 20261203052536. Adding a note or saving a task without reloading the deal is [PR 519](https://github.com/Johncoester/cla-portal-demo/pull/519). No database file. Not Live.
- Shortcut counts (JN-CRM-DEAL-SHORTCUT-COUNTS, tracker row 558): [PR 535](https://github.com/Johncoester/cla-portal-demo/pull/535). No database file. Not Live until someone checks a lead, a client, a company, and deal MD-26-97550 on TEST.

**Decisions**

- The first panel did not add rows. JN-CRM-DEAL-SHORTCUTS-1 lets a deal use the same activity and attachment rows a client uses. A deal note or task is visible only to someone who can see that deal. Reading, saving, and changing one row uses `private.crm_deal_visible`. The follow-up list uses that same check, because it runs as the database owner. Owner, status, and date filters run first. The deal check runs only on the rows those filters leave. Lead, client, company, and opportunity notes stay on the live rule. No new helper is added.
- JN-CRM-DEAL-SHORTCUT-COUNTS (tracker row 558) replaces the old Attachments-only count. Every shortcut shows the section's own number, including (0). The panel reads the heading already on the page. It does not ask the server again.
- Module links live on the top tabs, not on this panel.

## CRM module tabs (Feedback 36)

**How it should work.** The CRM top tabs keep their existing order and add Tasks, Meetings, and Calls after Deals: Home, Leads, Clients, Companies, Deals, Tasks, Meetings, Calls, then Pipeline, Dashboards, Reports, and Templates. Tasks opens CRM Home (My Open Tasks). Calls opens the Calls list. Meetings is grey "Coming soon" and is not a link. The left menu, Reports, Email Templates, and Home keep working.

**Status: In progress.** Janine Santos, Feedback 36, confirmed Nov 20 2026, 12:40 PM ET. Tracker F36, row 416. No database file. Not Live until someone checks a record on TEST.

**What's built**

- Tasks, Meetings, and Calls on the CRM top tab row, after Deals and before Pipeline.
- Tasks opens `#/crm` (CRM Home). Calls opens `#/crm/calls`. Meetings is grey text with "Coming soon" and does not open a page.
- A switched-off Calls module hides that tab. A Calls module in testing keeps the beta badge.
- The record's left panel no longer lists those modules.

**What's still missing**

- Not checked on TEST yet. Do not mark Live before that.
- There is no Meetings list page.

**Links**

- Spec: [docs/specs/crm-module-tabs.md](docs/specs/crm-module-tabs.md)
- Record shortcuts: [docs/specs/crm-record-shortcuts.md](docs/specs/crm-record-shortcuts.md)
- Pull request: [PR 404](https://github.com/Johncoester/cla-portal-demo/pull/404)

**Decisions**

- No database change. The existing tab order is kept. Tasks, Meetings, and Calls are inserted after Deals, in that order.
- Meetings is shown and disabled until a Meetings list exists. It is not a broken link.
- The CRM menu is unchanged.

---

## CRM task profile link (Feedback 29 item 6)

**How it should work.** On a CRM task, the page shows the lead or client that task belongs to. The name is a link back to that profile. The same page opens from Home and from Open Activities on a record.

**Status: In progress.** Janine confirmed this on Nov 16 2026, CRM Feedback 29 item 6. Pull request: [PR 339](https://github.com/Johncoester/cla-portal-demo/pull/339). No database file. Not Live until someone checks a task on TEST.

**What's built**

- A task on a lead shows that lead's name and links to the lead.
- A task on a client shows that client's name and links to the client.
- The name comes from the task when it is already there. Otherwise one read by that record's id fills it in.
- If the name cannot be read, the task still opens and says where to look. A company task does not invent a person.

**What's still missing**

- Not checked on TEST yet. Do not mark Live before that.
- The Home Related To and Contact Name columns are a separate item.

**Links**

- Spec: [docs/specs/crm-task-profile.md](docs/specs/crm-task-profile.md)
- Pull request: [PR 339](https://github.com/Johncoester/cla-portal-demo/pull/339)

**Decisions**

- No database change. The task already stores the record it belongs to.
- The link is built from that record id. A stored web address on the task is not used as the profile link.

---

## CRM Home task names (Feedback 29 item 5)

**How it should work.** On CRM Home, Related To and Contact Name show the lead or client the task was created under. Intro Call shows Marcus Vance. Each name is a link that opens that lead or client profile. A task that is not under a lead or a client leaves both columns blank, and the rest of the list still shows.

**Status: In progress.** Janine confirmed this on Nov 16 2026, CRM Feedback 29 item 5. Pull request: [PR 340](https://github.com/Johncoester/cla-portal-demo/pull/340). No database file. Not Live until someone checks CRM Home on TEST.

**What's built**

- Home asks for the signed-in person's tasks, then asks once for the names of the leads on that list and once for the clients on that list.
- Both columns show that name, and each name opens the lead or client profile.
- A name the read does not return stays blank. The task list still opens.
- Tasks under a company or an opportunity are unchanged.
- Opening one task still uses that task's own name read.

**What's still missing**

- Not checked on TEST yet. Do not mark Live before that.

**Links**

- Spec: [docs/specs/crm-home-task-names.md](docs/specs/crm-home-task-names.md)
- Pull request: [PR 340](https://github.com/Johncoester/cla-portal-demo/pull/340)

**Decisions**

- No database change. The task already stores the lead or client id. That id is not a foreign key, so the name cannot be embedded in the task read.
- A list that is only leads, or only clients, uses one extra read. A list with both uses one read for each table. It never reads once per task.
- Janine later asked to drop the Related To column. That follow-up is the next section. It is not part of PR 340.

---

## CRM Home My Tasks drops Related To (Feedback 29 follow-up)

**How it should work.** On CRM Home, My Tasks no longer has a Related To column. Contact Name is the name of the record the task belongs to, and it is a link. A lead opens that lead. A client opens that client. A company opens that company. A deal opens that deal, using the property address as the name. Due Date, Subject, Status, Priority, and Edit stay as they are. A task with no name still shows, with a blank Contact Name. The task page itself still has Related To.

**Status: In progress.** Janine Santos, Nov 18 2026, asked to remove Related To because it showed the same information as Contact Name, as long as Contact Name shows for tasks from every module. She confirmed on Nov 19 2026, 6:28 PM ET, with "Feedback 29 - Home tab tasks: Yes." No database file. Not Live until someone checks CRM Home on TEST.

**What's built**

- The Home task list no longer has Related To. The other columns on that list are unchanged.
- Contact Name links to the lead, client, company, or deal.
- The list asks once for each of those tables that the list actually uses. It does not ask once per task.
- A name the read does not return stays blank, and the rest of the list still shows.
- Opening one task is unchanged. That page still shows Related To.

**What's still missing**

- Not checked on TEST yet. Do not mark Live before that.
- A task under a pipeline opportunity still has a blank Contact Name. An opportunity does not have its own page.

**Links**

- Spec: [docs/specs/crm-home-tasks-related-to.md](docs/specs/crm-home-tasks-related-to.md)
- Pull request: [PR 383](https://github.com/Johncoester/cla-portal-demo/pull/383)

**Decisions**

- No database change. The task already stores which record it belongs to.
- The deal name is the property address, the same name the deal page uses.
- Related To stays on the task page. Only the Home list drops that column.

---

## Add dashboard charts to CRM Home (Feedback 31 item 1)
## Clone a CRM dashboard copies its charts
## CRM Calls menu link (Feedback 32 item 3)

**How it should work.** Each chart on a CRM dashboard has Add to Home. The chart then shows on that person's CRM Home, with Refresh, Rename, and Remove. The ... menu on Home has Reorder, with Move up and Move down (F31b, row 414). Dragging can also change the order. Rename and Remove do not change the chart on the dashboard. Remove only takes it off Home. There is no resize. Each person has their own Home charts.
**How it should work.** Clone on a CRM dashboard makes a new dashboard named like "Lead dashboard (copy)". Every chart comes with it: the same settings, filters, order, and size. The original dashboard stays as it was. A hidden chart is not copied. The copy is Only me.
**How it should work.** Calls in the CRM menu opens a list of calls already saved on a lead, client, or company. The subject opens that call. If there are no calls, the page says so. It is not the full Calls module.

**Status: In progress.** Janine confirmed this on Nov 18 2026, CRM Feedback 31 item 1. Pull request: [PR 359](https://github.com/Johncoester/cla-portal-demo/pull/359). A database file is included and has not been applied. Not Live until the lead applies it on TEST and someone checks Home there. Not merged.
**Status: In progress.** Janine confirmed this on Nov 18 2026, CRM Feedback 31 item 2. Pull request: [PR 357](https://github.com/Johncoester/cla-portal-demo/pull/357). No database file. Not Live until someone checks Clone on TEST.
**Status: In progress.** Janine, CRM Feedback 32 item 3, confirmed Nov 18 2026. Pull request: [PR 356](https://github.com/Johncoester/cla-portal-demo/pull/356). No database file. Not Live until someone checks Calls on TEST.

**What's built**

- Add to Home on every chart of a dashboard the person can open.
- Home shows those charts after the rest of the page, with Refresh, Rename, Remove, and Reorder (Move up and Move down) from the ... menu. Reorder is offered only when there are two or more charts. Dragging by the title can also change the order.
- The Home name and the Home order are stored for that person only. The dashboard chart is unchanged.
- If the person has no Home charts, Home does not ask again during that browser tab, and it does not load chart numbers.
- If the database file is not applied yet, Add to Home is hidden.
- Clone suggests "<name> (copy)" and saves that name, shortened so it still ends with " (copy)" when the original name is already at the 100-character limit.
- Every visible chart is copied in one save: name, type, module, measure, grouping, filters, width, height, and order.
- The dashboard's own owner and period filters are copied, so the charts match.
- A retired chart stays on the original only.
- A blank name is refused and nothing is saved.
- Calls in the CRM menu opens the list instead of saying the page does not exist.
- The list is one read of the calls already stored. Newer calls are first. Each subject opens the call that was already there.
- A missing call says it was not found and goes back to the list. A processor can see the list.
- The other CRM menu links still open their pages.

**What's still missing**

- The database file is not applied on TEST. Do not mark Live before that, and not before someone checks it there.
- Resizing was asked not to be built.
- Not checked on TEST yet. Do not mark Live before that.
- Scheduling, logging, and completing calls from this list are later, with the Calls, Meetings, and Tasks modules.

**Links**

- Spec: [docs/specs/crm-home-charts.md](docs/specs/crm-home-charts.md)
- Pull request: [PR 359](https://github.com/Johncoester/cla-portal-demo/pull/359)
- Spec: [docs/specs/crm-dashboard-clone.md](docs/specs/crm-dashboard-clone.md)
- Pull request: [PR 357](https://github.com/Johncoester/cla-portal-demo/pull/357)
- Spec: [docs/specs/crm-calls-menu.md](docs/specs/crm-calls-menu.md)
- Pull request: [PR 356](https://github.com/Johncoester/cla-portal-demo/pull/356)

**Decisions**

- List column preferences cannot hold this. Those rows are only the lead, client, company, and deal lists. A new table stores the chart id, the Home name, and the order.
- The file is not applied by this change.
- No database change. Charts already store their settings on the dashboard. The copy writes those rows in one batch.
- The copy is Only me. Sharing on the original is not copied.
- A hidden chart is not copied. Restore it on the original first if it should be included.
- No database change. The list uses the calls already stored. It does not add a table or a query.
- The full Calls module is not part of this change. The menu opens the short list so the link is not a dead end.

---

## Reorder charts on CRM Home (F31b, row 414)

**How it should work.** On CRM Home, the charts sit below the fixed sections (the task list, Today's Leads, and Amount by Stage). A **...** button at the top right opens a small menu with **Reorder**. Reorder is offered only when that person has two or more charts. It shows **Move up** and **Move down** on each Home chart, plus **Done**. The top chart's Move up and the bottom chart's Move down are greyed out. The new order is saved for that person and is still there after they leave Home and come back. A second click while a save is still running does not start another save. Another person does not see or change it. Refresh, Rename, and Remove keep working. With one chart, Reorder is greyed out and the menu says to add another chart. When Home has no charts, Reorder is greyed out and the menu says there is nothing to reorder.

**Status: In progress.** Janine Santos, Nov 19 2026, confirmed Nov 20 2026 ("yes, that's it"). Tracker F31b, row 414. Follow-up to JN-CRM-31-1 / PR 359. Reorder itself is [PR 393](https://github.com/Johncoester/cla-portal-demo/pull/393), merged. Janine's Nov 23 2026 retest on TEST failed: with one chart, Move up looked clickable and did nothing. This fix is [PR 423](https://github.com/Johncoester/cla-portal-demo/pull/423). It greys that out and offers Reorder only when there are two or more charts. No new database file. Not Live.

**What's built**

- The ... menu on CRM Home, with Reorder.
- Move up, Move down, and Done. The order is stored on that person's existing Home chart rows.
- Leaving Home and coming back shows the same order. Another person's Home is separate.
- Refresh, Rename, and Remove still work.
- An empty Home disables Reorder and shows a short note.
- One chart greys out Reorder and says to add another chart. Removing down to one chart closes Reorder.
- The top Move up and the bottom Move down are greyed out. Move buttons stay grey while a save is running.
- Dragging by the title can still change the order. It is not the only way.

**What's still missing**

- This one-chart fix is not checked on TEST yet. Do not mark Live before that.
- No new database file. Reorder still uses the Home chart rows that person already has.

**Links**

- Spec: [docs/specs/crm-home-charts.md](docs/specs/crm-home-charts.md)
- Pull request: [PR 423](https://github.com/Johncoester/cla-portal-demo/pull/423) (one chart, grey Move buttons)
- Earlier pull request: [PR 393](https://github.com/Johncoester/cla-portal-demo/pull/393)
- Earlier pull request: [PR 359](https://github.com/Johncoester/cla-portal-demo/pull/359)

**Decisions**

- No new database file. The order is the position already stored for that person.
- The menu has Reorder only. Zoho also shows Add Component and View in Full Screen. Those are not part of this change.
- Move up and Move down are the way to reorder. Dragging stays as an extra.
- Reorder needs two or more charts. One chart is not a list that can be reordered.
- The grey look for a disabled Move button is only on the Home charts, so other ghost buttons stay as they are.

---

## Document folders (FF-104)

**How it should work.** On an order, Documents keeps All files, Received, and Sent. A fourth tab, Folders, lists that order's folders and how many files are in each one. CLA staff can add a folder and move a document into a folder. Buyers, sellers, and agents do not see the tab. A new closing order gets eight folders (100 Processing through 700 Recorded Documents and Policies) instead of the five older names. Orders that already exist keep the folders and files they have.

**Status: In progress.** FF-104a (the Folders tab) is [PR 376](https://github.com/Johncoester/cla-portal-demo/pull/376). FF-104b (the eight folders on new orders) is [PR 377](https://github.com/Johncoester/cla-portal-demo/pull/377). The database file is not applied on TEST. Not Live.

**What's built**

- FF-104a: the Folders tab, the file count, Add folder, and Move, for Processor, Preprocessor, Transaction Coordinator, Admin, and Super admin. Sales can open the tab and see the counts. They cannot add or move.
- FF-104b: a new closing order gets the eight folders. An order that already exists keeps the folders it has. Title does not add a second copy of a folder name the order already has. "450 Final Closing Documents" and Title's "450 Prior Closing Documents" are both kept.

**What's still missing**

- Apply `supabase/migrations/20261125350000_order_default_folders.sql` on TEST. Do not mark Live before that, and not before someone checks a new order there.
- Master Template Library, Generate, Search Packages, a Word editor, Download Word, Download PDF, the Merge / Delete / Rename / Refresh / Download / Print / Send / eSign toolbar, and Drafts. John has not decided the eSign provider, the Word editor, or Delete / retention.
- A photo-ID upload on a new order no longer has an "IDs & personal" folder, so it is filed as Unfiled. Older orders still have that folder.

**Links**

- Spec: [docs/specs/document-folders.md](docs/specs/document-folders.md)
- Pull request: [PR 376](https://github.com/Johncoester/cla-portal-demo/pull/376) (FF-104a) and [PR 377](https://github.com/Johncoester/cla-portal-demo/pull/377) (FF-104b)
- Source: Francis Santos, Nov 19 2026, 1:15 PM ET, confirmed Nov 19 2026, 2:35 PM ET (Gmail 1a1f54e71ce7e8b6). Tracker FF-104a and FF-104b.

**Decisions**

- Phase 1 is the tab, then the default folders. Nothing else from the picture is built in this phase.
- The Title module keeps its own extra folder names. "450 Final Closing Documents" and "450 Prior Closing Documents" are different folders.

---

## Open a document folder (FF-107)

**How it should work.** On an order's Documents page, each folder on the Folders tab is clickable and opens to show the documents inside. People who can already upload can upload into the open folder. They can list, preview, and download those files. Staff who can already move files get a Move button inside the open folder that moves a file to another folder. Sales still cannot move files. The Word editor stays held. Buyers, sellers, and agents still do not see the Folders tab. Document visibility stays as it already is.

**Status: Building.** Tracker FF-107. Francis Santos, confirmed items 1-4 on Nov 23 2026, 12:04 PM ET (Gmail 1a2095e4887afd30) and item 5 on Nov 23 2026, 12:23 PM ET (Gmail 1a2096f682f1ada4). Source: Francis confirm-back Nov 23. Pull request pending, after FF-106 (PR 421). No database file.

**What's built**

- Folder names on the Folders tab, including Unfiled, open that folder.
- An open folder lists its files, with preview and download, a back link, and upload into that folder for people who can already upload.
- A Move button inside the open folder moves a file to another folder, for the same roles that can already move on the folder list.
- Sales can open a folder and see the files. They still cannot add, move, or upload.
- Buyers, sellers, and agents still do not get the Folders tab. Staff-only files in a folder stay hidden from them.

**What's still missing**

- Not merged or checked on TEST yet. Do not mark Live before that.
- The Word editor stays held ("save" means editing a document).

**Links**

- Spec: [docs/specs/ff-107-folder-open.md](docs/specs/ff-107-folder-open.md)
- Related: [docs/specs/document-folders.md](docs/specs/document-folders.md)

**Decisions**

- This is items 1-4 only. Move-from-folder and "save" are not built.
- Sales permissions stay as they are today.


## CRM Companies column sort (Feedback 30 follow-up item 1)

**How it should work.** On CRM, then Companies, each column header sorts the All Companies list. The first click sorts up. The second click sorts down. The same arrow used on Leads, Clients, and Deals shows the direction. Search, filters, and pages stay in effect.

**Status: In progress.** Janine Santos, Feedback 30 follow-up item 1, confirmed by email Nov 19 2026, 6:30 PM ET ("Yes"). Pull request: [PR 384](https://github.com/Johncoester/cla-portal-demo/pull/384). No database file. Not Live until this is merged and someone checks it on TEST.

**What's built**

- Companies uses the same header sort as Leads and Clients. The Sort menu is no longer on that list.
- The list still opens on Company Name, A to Z. A sort already saved on the login is kept.
- Search, Company Owner, Type, Archived, and the three time filters limit which companies are sorted. The next page continues that order.
- Blank city, owner, and times stay at the bottom. Clients, Orders, and Volume sort as amounts.

**What's still missing**

- A check on TEST after merge. Do not mark Live before that.

**Links**

- Spec: [docs/specs/crm-companies-sort.md](docs/specs/crm-companies-sort.md)
- Pull request: [PR 384](https://github.com/Johncoester/cla-portal-demo/pull/384)

**Decisions**

- No database file. The company list is already loaded, then sorted in the browser, the same way Leads and Clients sort after their list is loaded.
- Cache stamp 202611249800, so a saved copy of the Companies page is not reused.

---

## CRM owner lists include Sales Person users (F35)

**How it should work.** In the CRM, every owner dropdown and owner filter lists Unassigned, every active person who already has Can own CRM records turned on, and every active user with the Sales Person role. A disabled or removed person is not listed. Sales Team is not added by role. An admin who is not ticked stays off the list, the same as before. A salesperson can still change only a record they own, and can still assign a record only to themselves.

**Status: In progress.** Tracker F35, row 415. Janine Santos, Nov 19 2026 Feedback 35 video, confirmed Nov 20 2026, 12:40 PM ET ("yes, that's it"). The database file is not applied on TEST. Not Live until that file is applied and someone checks the Clients Owner filter on TEST.

**What's built**

- One owner rule for the picker and for saving an owner: an active Sales Person, or an active user with the tick.
- Lead Owner, Client Owner, Company Owner, and Deal Owner use that list: filters, Change owner, and the Add and Edit forms.
- The tick on User List is unchanged. A salesperson still cannot change a record they do not own.

**What's still missing**

- Apply `supabase/migrations/20261127020000_crm_sales_person_owners.sql` on TEST. Do not mark Live before that. Then sign in, open CRM, then Clients, and check that the Owner filter and the Client Owner field list the active Sales Person users plus the people who were already there.
- Spreadsheet import still matches an owner by the tick. Zoho sync is unchanged.

**Links**

- Spec: [docs/specs/crm-sales-owners.md](docs/specs/crm-sales-owners.md)
- Source: Janine Santos, Nov 19 2026 Feedback 35 video, and her Nov 20 2026, 12:40 PM ET "yes, that's it". Tracker F35, row 415.

**Decisions**

- The database file is required. A Sales Person cannot read every other salesperson's profile, so the existing owner list (a database function) is the one place that can show the full list. The pull request does not apply it.
- Sales Team is not added by role. Inactive users stay off the list.
- Cache stamp 202611289970, above main's 202611289960, so a saved copy of the shell is not reused.

---

## Mass update every field (CCB-21)

**How it should work.** Update a field on Leads, Clients, Companies, and Deals offers every editable field. Each field uses the right box (text, number, date, or a list) and checks the value before it saves. Notes are still added on the end. A salesperson changes only records they own. Create a task includes a list of CRM users so the task can be assigned.

**Status: In progress.** Janine Santos, Feedback 26, confirmed Nov 11 2026, and followed up Dec 2 2026. Database file `20261204030000_crm_mass_update_fields.sql` is not applied. Not Live.

**What's built**

- The field list, the matching input, and the checks. A client's relationship status is saved as relationship status, not as the CRM stage code.
- Selected rows and Select all matching use one bulk save.
- Create a task assigns a CRM user. On a deal it says the task goes to the file's Processor.
- A deal mass update does not change street, city, state, ZIP, closing date, purchase price, or loan amount. Those belong to the order.
- A local timing of 110,000 leads, as a non-superuser with row security and a row trigger, is one update, 634 ms.

**What's still missing**

- Apply the database file on TEST, then a person checks it. Do not mark Live before that.

**Links**

- Spec: [docs/specs/crm-mass-fields.md](docs/specs/crm-mass-fields.md)

---

## CRM row guard and list fixes

**How it should work.** A signed-in person can save a lead, company, or opportunity. Last Activity on a long client list still fills in. Mass update of Relationship status offers the list for that module, with the name shown on the record.

**Status: In progress.** The lead, from TEST after PR 524. Database file `20261204100000_crm_row_guard_system_field.sql` is not applied. Not Live.

**What's built**

- The row guard only looks at the system flag on an activity. Saving a lead, company, or opportunity no longer fails because that flag is missing.
- Leads and clients use their own status lists. The box shows the configured name and saves the stored value. Retired choices are hidden. A custom view uses that same list.
- Role in company and lead source use the configured list too. A retired role is not offered.
- Last Activity is read in groups of 150, with at most 6 requests at once. A failed group blanks only its own rows.

**What's still missing**

- Apply the database file on TEST, then a person checks a lead save. Do not mark Live before that.
- Role in company and lead source are checked against the configured lists, once per save.

**Links**

- Spec: [docs/specs/crm-mass-fields.md](docs/specs/crm-mass-fields.md)

---

## Custom view checkboxes and mass actions (F37)

**How it should work.** A custom view on Leads, Clients, Companies, or Deals has the same row checkboxes as that module's All list: one in the header for the page, and one on each row. The selection bar and the mass actions are the same ones (Update a field, Email, Change owner or Change salesperson, Create task, and Select all matching when the page is not the whole list). They act on the rows in that view, including the search on the view. A salesperson still changes only records they own, and the result says how many were saved and how many were skipped. The checkbox is not a column they can choose or drag.

**Status: In progress.** Tracker F37, row 417. Janine Santos, Feedback 37 video, confirmed Nov 20, 2026, 12:40 PM ET ("yes, that's it"). No database file. Not Live until this is merged and someone checks it on TEST.

**What's built**

- The custom view list uses the All list's selection bar and mass actions.
- Update a field on a Leads or Clients view uses the configured lists, including a renamed status and a retired one left off.
- Select all matching uses the rows that match the view, including the search typed on the view.
- Saved column order still shows. The checkbox stays in front and is not in Choose Columns.

**What's still missing**

- A check on TEST after merge. Do not mark Live before that.
- Update a field on Deals is still Notes, the same as All Deals. Closing date is not a mass-update field there.

**Links**

- Spec: [docs/specs/crm-view-bulk.md](docs/specs/crm-view-bulk.md)
- Source: Janine Santos, Feedback 37 video, and her Nov 20, 2026, 12:40 PM ET "yes, that's it". Tracker F37, row 417.

**Decisions**

- No database file. The existing mass update and mass email already accept the ids of the rows to change. A view's criteria are not the All list's filters, so Select all matching sends those ids, one page at a time, instead of asking for a new database function.
- The checkbox is not stored as a column, so the drag order from the column chooser is unchanged.
- Cache stamp 202611290610, above main's 202611290600, so a saved copy of the shell is not reused.

---

## Workflow definitions

**How it should work.** An admin arranges task templates into a saved flowchart for each role and file type.

**Status: Replaced by Task Builder.** Nothing separate will be built. The Task Builder section above covers this (TB-1 to TB-9; TB-9 merged Nov 21 2026 as [PR 398](https://github.com/Johncoester/cla-portal-demo/pull/398)).

**What's built**

- See Task Builder. The first attempt, [PR 7](https://github.com/Johncoester/cla-portal-demo/pull/7), was closed and is not on main.

**What's still missing**

- Nothing for this item. Anything still missing is listed under Task Builder.

**Links**

- Task Builder section in this file. [PR 7](https://github.com/Johncoester/cla-portal-demo/pull/7) (closed).

**Decisions**

- Do not merge PR 7 (John, Nov 12, 4:41 PM ET, t1550u). Task Builder replaced it.

---

## CRM import preview 500 fix

**How it should work.** When staff preview a CRM import, the portal shows a normal preview result. The trial rows are still rolled back, so nothing is saved from the preview.

**Status: Replaced by CRM-201.** The "CRM import preview row reasons (CRM-201)" section in this file covers this work ([PR 314](https://github.com/Johncoester/cla-portal-demo/pull/314)).

**What's built**

- See CRM-201. The first attempt, [PR 139](https://github.com/Johncoester/cla-portal-demo/pull/139), was closed and is not on main.

**What's still missing**

- Nothing for this item. CRM-201's own status says what's left there.

**Links**

- CRM-201 section in this file. [PR 139](https://github.com/Johncoester/cla-portal-demo/pull/139) (closed).

**Decisions**

- Do not merge PR 139: its database file would overwrite the later Janine deal-name import change (John, Nov 12, 4:41 PM ET, t1550u).

---

## TC dashboard EMD, ALTA review, and admin fees (TC-DASH-EMD-1, TC-DASH-ALTA-1, TC-DASH-EMDSTAT-1, TC-DASH-FEES-1)

**How it should work.** On the outside Transaction Coordinator dashboard (Outstanding tasks and File overview, the My files home from TC-DASHBOARD-1), two cards sit between those sections. Outstanding / overdue EMDs lists the coordinator's open files where the earnest money is not marked received, using the existing deal fields (amount, due date, holder, and the received flag). Overdue means the due date has passed; outstanding means it is not received and is not yet due, or has no due date. Each row opens the file. ALTA review needed lists the coordinator's open files whose closing date is today through the next 2 days. That card is a closing-date reminder only; it does not read an ALTA status. File overview also shows EMD received as Yes or No for each file, and Admin fees (the admin fee and any other fees the agent entered, with a label when there is more than one). Commission stays in its own column. A client never sees the fee columns. Buyers and sellers never see agent fees, the same as on the file.

**Status: In progress.** John Coester, chat, Nov 22 2026, 1:23-1:26 PM ET, from TC feedback Nov 20. Tracker items TC-DASH-EMD-1, TC-DASH-ALTA-1, TC-DASH-EMDSTAT-1, and TC-DASH-FEES-1. No database file. Not Live until this is merged and checked on TEST.

**What's built**

- Outstanding / overdue EMDs and ALTA review needed cards on the outside dashboard, after Outstanding tasks and before File overview. They use the same files the dashboard already loads.
- File overview has an EMD Received column (Yes / No, or a dash on a refinance) and an Admin fees column next to Commission, only for people who can already see agent fees on that file.
- Admin fees come from the same per-file fee read already used for Commission (capped at 12, after the page is drawn). The database still decides which sides a TC may see.

**What's still missing**

- A check on TEST after merge, with a fake TC login and at least one overdue EMD and one file closing within 2 days. Do not mark Live before that.
- The ALTA card does not use `alta_received` and does not add a TC sign-off or "ready to send to the client" step. Those were later asks from the Nov 20 TC feedback and are not in this item.
- The home is called Dashboard (TC-DASHBOARD-LABEL-1, [PR 408](https://github.com/Johncoester/cla-portal-demo/pull/408), merged Nov 22 2026).

**Links**

- Spec: [docs/specs/tc-dashboard-emd-alta.md](docs/specs/tc-dashboard-emd-alta.md)
- Source: John Coester, chat, Nov 22 2026, 1:23 PM ET ("outstanding, overdue EMDs" and "Auto review needed... two days before closing"), 1:25 PM ET (EMD received Yes or No on File overview), and 1:26 PM ET (admin fees the agents enter). From TC feedback Nov 20.

**Decisions**

- "Auto review needed" is treated as ALTA review needed, as a closing-date reminder for files closing today through today+2. Past closings and files more than 2 days out are left off. `deals.alta_received` already exists, but this card does not filter on it.
- EMD received is `deals.emd_received` (the same flag used to mark funds received and to start Task Builder EMD flows). Amount, due date and holder are `deals.emd_amount`, `deals.emd_due_date` and `deals.emd_holder`. The Accounting contract-terms `emd_receipt` field is not used; that sheet cannot mark funds received.
- Files with no EMD amount, due date, or holder are left off the outstanding EMD card. Refinance files have no EMD.
- No new database file: the dashboard's existing open-file read now also asks for those four EMD columns. Admin fees reuse `getAgentFees`.
- Cache stamp 202611291400, above main's 202611290700 and clear of open PR 407's 202611290800, so a saved copy of the shell is not reused.

## Only communicate with TC (TC-ONLY-1, TC-ONLY-2, TC-ONLY-2b, TC-ONLY-2c)

**How it should work.** On a file's Order Contacts, each buyer's agent and listing agent row has an **Only communicate with TC** box. CLA staff who run the file (processor, pre-processor, CLA TC, Admin) can tick it. When it is ticked, every email and portal alert meant for that agent on that file goes to their transaction coordinator instead: the Buyer Agent TC or Listing Agent TC on the same side who is linked to that agent. The box is disabled until a TC is linked on that side. The email compose and the Email sellers and agents preview say when an email will go to the TC instead.

**Status: In progress.** John Coester, phone call and chat, Nov 22 2026, 3:12-4:09 PM ET. TC-ONLY-1 (the routing in the database, [PR 412](https://github.com/Johncoester/cla-portal-demo/pull/412)) is Live on TEST, merged Nov 22 2026, 8:12 PM ET. TC-ONLY-2 (the screens, [PR 414](https://github.com/Johncoester/cla-portal-demo/pull/414)) is Live on TEST, merged Nov 23 2026, 7:16 AM ET. TC-ONLY-2b ([PR 415](https://github.com/Johncoester/cla-portal-demo/pull/415), Live Nov 23 2026, 8:10 AM ET) fixes what the CRM Bot's review of PR 414 found. TC-ONLY-2c (this section's PR) fixes what its review of PR 415 found, and adds one small database file (20261129050000_tc_only_needs_tc_email.sql).

**What's built**

- TC-ONLY-1: `deal_participants.tc_only`, and `private.resolve_recipients`, which is checked on every queued email (outbox), every portal alert and every typed Gmail send. It swaps the agent for their TC, or holds the email when no TC is linked. Every swap and hold is logged in `comm_redirect_log`.
- TC-ONLY-2: the box on Order Contacts, with a line under it saying who gets the emails or what to add first. The compose shows a note when a TC-only agent is in To, Cc or Bcc. The Email sellers and agents preview shows a note on that agent's message.
- Outside users (agents, TCs, buyers, sellers) never see the box or the notes.

**What's still missing**

- The team's answers to the Nov 22 questions (alerts too, threads, fee and title notices, who can tick it). The defaults are in [docs/specs/tc-only.md](docs/specs/tc-only.md).
- The Task Builder pages do not show the note. Task Builder emails are still routed by the database.

**Links**

- Spec: [docs/specs/tc-only.md](docs/specs/tc-only.md)
- TC-ONLY-2b (CRM Bot review of PR 414, Nov 23): a TC with a name but no email counts as no TC, so the screens say the email is held instead of "goes to <TC>". When the TC has no portal login, a line says in-app alerts for that agent are held. Admin and Super admin need the admin flag, like the server. The compose matches an agent by their contact email or their portal-login email, like the server. Sales staff no longer make a status read the server would refuse.
- TC-ONLY-2c (CRM Bot review of PR 415, Nov 23): when a TC has no portal login, the screens say portal alerts and most automatic emails are held until the TC is invited, while emails staff type and title package, post-closing, scheduling and Task Builder emails still go to them. With two TCs where only one has a login, it's worded per TC (the alerts go to the one with a login). A TC with no email shows one message. The server now refuses to tick the box when no linked TC on that side has an email.
- FF-108 (Francis, report Nov 23 2026 12:40 PM ET, confirmed 1:23 PM ET): on Order Contacts, adding a TC for the listing agent (or buyer's agent) now also links them to that agent, so that agent's box can be ticked; before, the TC showed on the file but the box stayed greyed out. Each TC is listed directly under their agent. The greyed-out text names the agent ("Add a Listing Agent TC for <agent> first to use this."), and says when that side's TC is on the file but not linked. No database file. FF-108b adds the required Assigned to dropdown on Add Contact and Edit Contact (see the section below).
- TC-ONLY-3 (Francis, answers Nov 23 2026 1:30 PM ET): fee change notices (email and portal alert) and title commitment emails now go to both the agent and their TC; everything else still goes to the TC only. The greeting on an email moved to a TC is "Hello <TC first name>". The other four answers already matched. Database file 20261129110000_tc_only_both_and_hello.sql; gmail-send updated for typed emails.
- PRs: [412](https://github.com/Johncoester/cla-portal-demo/pull/412) (routing), [414](https://github.com/Johncoester/cla-portal-demo/pull/414) (screens), [415](https://github.com/Johncoester/cla-portal-demo/pull/415) (review fixes), TC-ONLY-2c (second review fixes + server guard), FF-108 (listing side, TC order, clearer text), TC-ONLY-3 (fee/commitment notices to both, Hello greeting).

**Decisions**

- The screens only explain what will happen. The database (TC-ONLY-1) decides who actually gets each email, so an old page or a direct API call can't get around it.
- A box that's already ticked can always be unticked, even after the TC was removed. That way staff can always turn emails back on to the agent.


## Assigned to on Add and Edit Contact (FF-108b)

**How it should work.** On Order Contacts, when the role (Add contact) or contact type (Edit contact) is Transaction coordinator, a required **Assigned to** dropdown offers **Buyer's Agent TC** and **Listing Agent TC**. It stays visible even when staff pick an existing coordinator who already has a link to an agent; the known side is pre-selected and can be changed. Saving puts the coordinator on the chosen side, so they list under that agent. Place Order and Parties are unchanged.

**Status: Building.** Tracker item FF-108b. Francis Santos, follow-up to FF-108, confirmed Nov 23 2026 5:21 PM ET (Gmail 1a20a80a4cca28a6), with a mockup of the Edit contact form. Pull request: [PR 434](https://github.com/Johncoester/cla-portal-demo/pull/434). No database file.

**What's built**

- Add Contact and Edit Contact show Assigned to * (Buyer's Agent TC / Listing Agent TC) whenever the person is a Transaction coordinator.
- An existing coordinator with a prior `agent_tc_links` row still sees the dropdown; that side is pre-selected and can be changed. The chosen side is what is saved on the file.
- Required validation, and a plain-language message when the chosen side's agent is not on the file.
- Moving a coordinator from one side to the other adds the new role and removes the old one on this file.

**What's missing**

- Not on TEST yet. No database file. Cache stamp 202611302200.

**Links**

- Spec: [docs/specs/ff-108b-tc-assigned.md](docs/specs/ff-108b-tc-assigned.md).
- Related: [Only communicate with TC](#only-communicate-with-tc-tc-only-1-tc-only-2-tc-only-2b-tc-only-2c), [Transaction coordinator, one choice (TC-5)](#transaction-coordinator-one-choice-tc-5).

**Decisions**

- The one role label stays "Transaction coordinator". Assigned to is how the side is chosen on Add and Edit Contact.
- No database change: `deal_participants` already stores Buyer Agent TC / Listing Agent TC, and saving that role still links the coordinator to that side's agent.
- Place Order and Parties keep the earlier "Which agent are they linked to?" follow-up.

---

## Edit contact from agent to coordinator (FF-118)

**How it should work.** On Order Contacts, Edit contact can correct a person who was added as the buyer's agent or the listing agent by mistake. Changing Contact type to Transaction coordinator and choosing Assigned to changes that same person's role on the file. The agent spot they left is empty until the real agent is added. A different person who is already the agent on that side, including someone with the same email, is still refused. Parties and the file overview show the new role. Their portal access follows the new role: they are not the agent anymore, and once a real agent is on that side they can work the file as that agent's transaction coordinator.

**Status: Building.** Tracker row 521, item FF-118. Francis Santos, Gmail 1a22e47e2280ae10 (4:06 PM ET, Nov 30 2026), confirmed Gmail 1a22e6b74a570a23 (4:45 PM ET). Priority High. Pull request: [PR 486](https://github.com/Johncoester/cla-portal-demo/pull/486). No database file. Not Live. Not applied on TEST.

**What's built**

- Edit contact no longer treats the person's own current agent row as a different person. Saving replaces that role: Listing Agent becomes Listing Agent TC, and Buyer's Agent becomes Buyer's Agent TC. The old agent row is removed before the coordinator row is saved, so the existing before-insert guard does not count it.
- The same replacement applies when the opened row is the agent on the other side (a listing agent can be corrected to the buyer's coordinator, and the reverse).
- Choosing Assigned to and leaving it on Select... is still refused, and the form keeps what was typed.
- Adding a coordinator who is a different contact, but the same person as the agent already on that side, is still refused with the same sentence.
- Parties and the staff overview read the new role. With no agent left on that side, the agent spot shows Not specified. After a real agent is added, that agent is linked to the coordinator already on the file, and the coordinator's portal opens the file as Transaction Coordinator for that agent.
- The place-on-file trigger for a linked coordinator is unchanged, including the known gap where `pg_trigger_depth() > 1` also silences the "added to order" email (tracker row 518).

**What's missing**

- Not on TEST. No database file, so nothing to apply. Not Live until this is merged and Francis confirms it on TEST.
- Changing a buyer, seller, or lender into a coordinator from this dialog adds the coordinator role. It does not remove the buyer, seller, or lender row. The dialog does not ask which agent role to use when Contact type is changed back to Realtor.

**Links**

- Spec: [docs/specs/ff-118-edit-contact-role.md](docs/specs/ff-118-edit-contact-role.md).
- Pull request: [PR 486](https://github.com/Johncoester/cla-portal-demo/pull/486).
- Related: [A coordinator cannot be the agent (TC-SELF-BLOCK)](#a-coordinator-cannot-be-the-agent-tc-self-block), [Assigned to on Add and Edit Contact (FF-108b)](#assigned-to-on-add-and-edit-contact-ff-108b).

**Decisions**

- No new database file. The guard that refuses a coordinator who is already the agent stays a before-insert trigger. Edit contact removes the agent's own row first, then saves the coordinator row. A failed save puts the agent row back.
- Portal access is not a new rule. It follows the role on the file, the same way a coordinator already sees the file once an agent is on that side.
- Cache stamp 202611314700 on the shell, the file page, and Order Contacts.

---

## Disbursement date follows the settlement date on a purchase (MF-060)

**How it should work.** On a purchase file, when the processor changes the settlement (closing) date, the disbursement date changes to match it. The disbursement date can still be changed by hand. A hand-set date lasts until the next settlement date change, then it follows the settlement date again. Refinances are not touched (4th business day after closing, or the processor's date).

**Status: In progress.** Matt Landsberg, "Portal Feedback Nov 22" notes and recording; confirmed with corrections Nov 22 2026, 1:54 PM ET (Gmail 1a2049c9ec631d7b). Tracker row 438. One database file. Not Live until it is merged and applied on TEST.

**What's built**

- A database rule on the file's closing date: on a purchase, a closing date change clears a hand-set disbursement date, so the file shows the closing date. It works the same from the top of the file, Basic Info, Edit order details, or anything else that changes the closing date.
- Changing both dates in one save keeps the disbursement date typed in that save. Other saves leave a hand-set date alone.
- The disbursement date fields on purchases say that changing the closing date resets it.

**What's still missing**

- Nothing.

**Links**

- Spec: [docs/specs/mf-060-disbursement-follows-settlement.md](docs/specs/mf-060-disbursement-follows-settlement.md)
- Related: FF-071 #23 / FF-052 / MF-050 (disbursement date field), FF-097 (dates at the top of the file).

**Decisions**

- Matt's email did not say whether a hand-set date survives a later settlement change, so John's default applies: it always follows the settlement date, and a manual edit lasts only until the next settlement change.
- Blank disbursement date = automatic, as before, so a cleared date shows the closing date on a purchase and keeps working if the file later becomes a refinance.
- The buyer closing-date lock is held and not touched.

---

## Buyer and seller names on Tasks (MF-061)

**How it should work.** On a file's Tasks screen, each buyer or seller task shows that person's name, with Buyer or Seller under it, instead of the generic "Client-Seller" or "client" label, so staff can tell whose task they are changing. The buyer and seller logins see their own names the same way on their To-do list. The task page says "For Sally Seller (Seller)".

**Status: In progress.** Matt Landsberg, "Portal Feedback Nov 22" notes and recording; confirmed Nov 22 2026, 1:54 PM ET (Gmail 1a2049c9ec631d7b). Tracker row 439. No database file. Not Live until it is merged and checked on TEST.

**What's built**

- Assigned to on File > Tasks names the buyer or seller (every name for a whole-side task; entity name for an entity; Borrower on a refinance). "Fill in for client" names the person. The Edit task box names the person.
- Buyer and seller To-do lists name the person. The task page header and the "only ... can mark this complete" note name the person.
- Names come from the existing per-file contacts and entities reads, cached once per file and started with the task rows.

**What's still missing**

- Nothing for this item. The cross-file All Tasks page and the TC overview keep their own labels.

**Links**

- Spec: [docs/specs/mf-061-task-party-names.md](docs/specs/mf-061-task-party-names.md)
- Related: MF-060 (row 438).

**Decisions**

- The label format is the name, then the side word under it ("Sally Seller" / "Seller"), matching Matt's "Bob Smith seller".
- No database change: the reads already exist and keep their row rules.

---

## MF-060b: follow-ups from the CRM Bot's reviews of MF-060 and MF-061

**How it should work.** On a purchase, clearing the settlement date leaves the disbursement date as it was; setting a new settlement date still resets it. When a hand-set disbursement date is reset, the file's activity log says so. On Tasks, outside viewers see only the party names their Contacts screen already shows, and names are always escaped.

**Status: In progress.** John, Nov 23 2026, from the CLA CRM Bot's post-merge reviews of PR 413 and PR 416. Tracker row MF-060b. Database file `20261129050000_disbursement_keep_on_clear.sql`.

**What's built**

- Trigger change (`and new.closing_date is not null`) plus a `disbursement.date` activity log entry, with a rollback and a scratch Postgres test (`test/test-disbursement-keep-on-clear-sql.sh`). The demo data follows the same rule.
- MF-061 tests for name escaping and per-role access (`test/test-task-party-names-access.js`), and a note in the MF-061 spec on who sees which names.

**What's still missing**

- The Disbursement Details date is not changed (John is asking Matt).

**Links**

- Specs: [docs/specs/mf-060-disbursement-follows-settlement.md](docs/specs/mf-060-disbursement-follows-settlement.md), [docs/specs/mf-061-task-party-names.md](docs/specs/mf-061-task-party-names.md)

---

## CRM search results open the record (Feedback 39)

**How it should work.** On CRM Search Results, the record name is a link and opens that record the same way the suggestion in the top search box already does. A client or lead shows the full name (Brendan Gallagher), not only the last name. A company shows its company name. A deal shows the property address. Tasks, meetings, and calls open from their subject or title.

**Status: In progress.** Janine Santos, CRM Feedback 39, video Drive 1VRilAQ7JTZirY-5HgV4TVaP_ev-An0mZ. Confirmed by email "Yes, that's it" on Nov 24 2026, 1:20 PM ET. She also asked for the full name and for search results to come up faster. No database file. Not Live until this is merged and someone checks it on TEST.

**What's built**

- The record name on Search Results is a link to the same address the suggestion uses: Clients `#/crm/contacts/<id>`, Leads `#/crm/leads/<id>`, Companies `#/crm/accounts/<id>`, Deals `#/crm/deals/<id>`, and the task, meeting, and call pages.
- A stored name that is only the last name, when the first name is also saved, shows both. A name that is already the full name stays as saved. Companies and deals keep their own names.
- Search asks for every module at the same time. It does not read last-activity rows, and it does not read every column of a lead or an activity. The header box still waits 200 milliseconds after a keystroke.

**What's still missing**

- Not checked on TEST yet. Do not mark Live before that.
- The contact, company, and deal lists are still one read each of the existing list. Making those reads narrower would be a database change, and this item does not include one.

**Links**

- Spec: [docs/specs/crm-search-result-links.md](docs/specs/crm-search-result-links.md)

**Decisions**

- No database change. The faster search is only the page asking for the modules together and skipping reads this page does not show.
- Rule 9 waived by John on Nov 21 for CRM items.

## Admins edit an agent's profile (JC-AGENT-EDIT-1)

**How it should work.** An Admin or Super admin can edit a real estate agent's profile for them: the profile picture (upload, replace or remove), name, brokerage, cell and office phone. It is what the agent's buyers and sellers see. Email stays locked. Only the agent edits their birthday, license and address.

**Status: Building.** Tracker item JC-AGENT-EDIT-1 (Requests row 471). John Coester, chat Nov 25 2026, 1:57 PM ET, "yes" to build. Pull request pending. Database file `20261131060000_admin_edit_agent_profile.sql`, not applied on TEST yet. Needs a rule 27 review (who can change what).

**What's built**

- **Edit agent profile** button on User List > Edit User for an agent, and on an order's Contacts tab for a Buyer Agent or Listing Agent row with a portal login (Admins only).
- The page reuses the agent's own form (`agent-profile-form.js`, staff mode): picture, first and last name, cell, brokerage, office phone. Same picture checks as the agent's upload.
- The database (`admin_update_agent_profile`, SECURITY DEFINER) refuses anyone who is not an Admin (`private.is_admin()`, the User List check), writes only those fields, and only for an active agent login. Storage lets an Admin write only `<agent id>/avatar.jpg` in `agent-photos`.

**What's still missing**

- Not on TEST yet. Cache stamp 202611310600.
- The edit is not written to a file's activity log (it is not tied to one file).

**Links**

- Spec: [docs/specs/jc-agent-edit-1-admin-edit-agent-profile.md](docs/specs/jc-agent-edit-1-admin-edit-agent-profile.md)
- Related: agent invites and My Agent Profile (John, Nov 4).

**Decisions**

- "Admin" means the portal's existing Admin check (role Admin or Super admin, or the Admin access tick), not a new list.
- Email is locked; the sign-in provider changes it.

---

## Documents From column shows the real sender (FF-113)

**How it should work.** On a file's Documents list, the From column shows the real sender: the email's From on a document that arrived as an email attachment, and the person who uploaded it when an agent or client added it in the portal. It must not show the file processor just because the attachment landed in their mailbox.

**Status: Building.** Tracker item FF-113. Francis Santos, Gemini notes of the Nov 23 2026 2:35 PM ET meeting (Gmail 1a20abbd6b7e823a); confirm-back 1a20af12dc3a104a; she confirmed "Both" on Nov 24 2026 at 6:18 PM ET. Pull request pending. No database file.

**What's built**

- Gmail-copied attachments (rows with an email attachment key) take their From name from the file's email record, not from the processor mailbox stored as the uploader.
- If that From address is someone on the file, the column shows their name and file role, the same way an upload does.
- Documents uploaded by an agent or client still show that person (MF-045). Search and the From sort use the name that is shown.
- A buyer or seller still sees "CLA Title & Escrow" for a document another party uploaded.

**What's still missing**

- Not on TEST yet. No database file. Cache stamp 202611310500.
- Existing emailed attachments show the real sender when the email record is still on the file. If that record is missing or From is blank, the column falls back to the stored uploader (usually the processor) or "Not recorded". Nothing was backfilled.

**Links**

- Spec: [docs/specs/ff-113-documents-from.md](docs/specs/ff-113-documents-from.md)
- Related: [MF-045 Documents From](#file-page-fixes-from-janines-nov-12-video) (name and role of whoever shared a document).

**Decisions**

- No database change and no change to `uploaded_by`. Access and sharing still use the stored uploader. The Documents list only changes what From displays.
- Francis confirmed both cases: emailed attachments and agent or client uploads.

---

## Notifications appear without a refresh (FF-115)

**How it should work.** A new notification shows up on its own in the number on the bell and in the list under the bell. Staff do not have to refresh the page.

**Status: In progress.** Tracker item FF-115, row 468. Pull request: [PR 442](https://github.com/Johncoester/cla-portal-demo/pull/442). Francis Santos, from the Gemini notes of the Nov 23 2026 2:35 PM ET meeting (Gmail 1a20abbd6b7e823a); confirm-back 1a20af12dc3a104a. She confirmed "Both" (bell/badge and inbox/activity list) on Nov 24 2026 at 6:18 PM ET. Database file `supabase/migrations/20261131030000_notifications_realtime.sql` (rollback in `supabase/rollbacks/`). Not applied on TEST yet. Not Live until this is merged, that file is applied, and someone checks it on TEST.

**What's built**

- The first unread count is still the one the shell already loads. The live update does not add a second read when the page first draws.
- On TEST, after the database file is applied, the page listens for this person's rows in the notifications table (Supabase Realtime). The badge updates when a row arrives or is marked read. If the list under the bell is open, that list updates too.
- If the listen is not available (the mock demo, or a failed listen), the page checks again every 30 seconds and pauses that check while the tab is hidden.
- The listen is closed on logout and when the signed-in person changes, including View as.
- Fix (E2E-GREEN-1, Nov 25 2026): closing the listen no longer loops. Removing the channel made Supabase report it closed, and the old code removed it again on that report, which repeated until the browser threw "Maximum call stack size exceeded". The walkthrough (e2e-roles) caught it on the agent fees and task due date pages. The channel is now removed once.

**What's still missing**

- The database file is not applied on TEST yet. Do not mark Live before that and a check on TEST.
- The Activity Log page (`#/activity`) is a different list and is not part of this item.

**Links**

- Spec: [docs/specs/ff-115-notification-refresh.md](docs/specs/ff-115-notification-refresh.md)

**Decisions**

- Prefer Realtime because staff can already read their own `notifications` rows under RLS (`notifications_select`). The migration only adds that table to the realtime publication and sets replica identity full. Who can see which notifications does not change.
- Francis confirmed both the bell badge and the notifications list (Nov 24 2026, 6:18 PM ET).

---

## Password show/hide eye (FF-110)

**How it should work.** On the login screen and on the invite / set-password screens (agent invite, client invite, and HR employee invite, including the "choose a new password" reset form), every password field has an eye icon that shows or hides what was typed. The button is labeled for a screen reader, works from the keyboard, and is large enough to tap on a phone.

**Status: In progress.** Tracker row 458, FF-110. Francis Santos, from Gemini notes of the Nov 23 2026 2:35 PM ET meeting (Gmail 1a20abbd6b7e823a); confirm-back 1a20af12dc3a104a. She confirmed "Both" (login and invite / set-password) on Nov 24 2026, 6:18 PM ET via Francis Feedback. No database file. Not Live until this is merged and someone checks it on TEST.

**What's built**

- A show/hide button is added to each password field on those screens, including Confirm password.
- The field starts hidden. The button says "Show password" or "Hide password", can be reached with the keyboard, and has a 44-pixel tap target.

**What's still missing**

- Not checked on TEST yet. Do not mark Live before that.

**Links**

- Spec: [docs/specs/ff-110-password-toggle.md](docs/specs/ff-110-password-toggle.md)

**Decisions**

- Francis, Nov 24 2026 6:18 PM ET: the eye appears on both the login screen and the invite / set-password screen.
- The e2e Gmail setup fields (Google client ID and secret) are not portal password fields and are unchanged.

---

## CRM Send Email templates and Cc (JN-CRM-CC-1)

**How it should work.** On a Client, Lead, or Company, Send Email → Insert Template offers that module's templates. Send saves the email on the record as Drafted (not sent). A Cc added in that window is kept and shows in the record's email history. A Deal has no email templates. A report has no email templates. Nothing is actually sent.

**Status: In progress.** Janine Santos, TEST portal, Nov 24 2026, 6:06 PM ET. Tracker JN-CRM-CC-1 (row 470). No database file. Not Live until this is merged and someone checks it on TEST. Pull request: #441.

**What's built**

- The hosted Send Email window keeps the module the record page already passed (`contact` for a Client, and the same for a Lead, Company, Opportunity, or Deal). Insert Template opens that module's templates instead of saying there are no report templates.
- A Deal still has no templates. The message says Deal. A report still says there are no report templates.
- Cc and Bcc typed in Send Email are stored on the draft. The email history on the record shows the Cc. Opening the email shows it again. Nothing is sent.

**What's still missing**

- Not checked on TEST yet. Do not mark Live before that.
- An Opportunity still cannot store its own Send Email draft. The saved-email table only allows a lead, client, company, or deal. The pipeline Email button is a different window and already uses Opportunity templates. Changing that would be a database change, and this item does not include one.

**Links**

- Spec: [docs/specs/crm-send-email-template.md](docs/specs/crm-send-email-template.md)

**Decisions**

- No database change. The module was dropped in the hosted compose context, and Cc was left off the saved row. Both are fixed in the CRM hosted code only.
- No cache stamp change. The shell stays at 202611310200.
- Rule 9 waived by John on Nov 21 for CRM items.

---

## Remove Forwarding Address from Buyer Intake (MF-074)

**How it should work.** A buyer's Personal information form does not ask for a forwarding address. A seller's Personal information form still does, and sellers still have the separate Forwarding address task. A buyer copy that already has a saved forwarding address keeps it.

**Status: Building.** Tracker item MF-074. Matt Landsberg, Portal Feedback Nov 25 2026, 2:47 PM ET, confirmed the same day. Database file `supabase/migrations/20261131080000_personal_info_v9.sql`, not applied on TEST yet. Not Live until this is merged, that file is applied, and Matt checks it on TEST.

**What's built**

- personal_info v9 is the same as v8, except Forwarding address is seller-only.
- New buyer copies, and untouched to-do copies with no answers, use v9.
- Copies with saved answers stay on their current version.

**What's still missing**

- The database file must be applied once on TEST after merge.
- Not checked on TEST yet.

**Links**

- Spec: [docs/specs/mf-074-buyer-forwarding.md](docs/specs/mf-074-buyer-forwarding.md)

**Decisions**

- v6–v8 are left historically correct. The change is a new version, not a rewrite of `SHARED_WITH_SELLER`.
- The standalone seller Forwarding address task is not changed by MF-074. MF-096 later adds an optional notes box on that task only.

## Additional instructions on Confirm HOA Information (MF-097)

**How it should work.** On the seller task Confirm HOA Information, there is an optional box labeled "Additional instructions or notes". The seller can leave it blank. Saving and opening the task again keeps what they typed. Forwarding address stays version 2 from MF-096 and does not get this HOA field.

**Status: Building.** Tracker row MF-097 (Requests row 530). Matt Landsberg, Portal Feedback Dec 1 2026, 11:26 AM ET (Gmail 1a2326dd12b46efb), Seller User item 6. Confirmed Dec 1 2026, 3:16 PM ET (Gmail 1a23340d083262bb). Database file `supabase/migrations/20261201210000_mf097_hoa_notes.sql`, not applied on TEST. Apply it after MF-096. Not Live until this is merged, that file is applied, and Matt checks it on TEST. This database file needs a rule 27 review before merge.

**What's built**

- hoa_info v3 is v2 plus one optional textarea, "Additional instructions or notes".
- New seller copies, and untouched to-do copies with no answers, use v3.
- A copy that already has saved answers stays on its version and keeps those answers.
- A failed save (for example a bad management email) does not wipe the notes or the other answers.

**What's still missing**

- Rule 27 review, then merge and apply the database file on TEST.
- Not checked on TEST yet. Do not mark Live before that.

**Links**

- Spec: [docs/specs/mf-097-hoa-notes.md](docs/specs/mf-097-hoa-notes.md)

**Decisions**

- Only untouched to-do copies with no answers move to v3. That is the same rule as the other task-template versions.
- Ticking "No HOA or condo association" hides this box with the other HOA questions, the same way Notes hides on Home warranty.
- Forwarding address stays version 2 from MF-096. This change does not edit that version. MF-042 is related and is not a duplicate.
- Apply this database file after MF-096 and MF-092. The stamp is 20261201210000, which is after MF-096 (20261201130000) and MF-092 (20261201193000). Seller proceeds stays version 5. Forwarding address stays version 2.

## Require ID front and back (MF-070)

Matt Landsberg, Portal Feedback Nov 25 2026. Tracker item MF-070.

**Status: Building.** Database file `supabase/migrations/20261131090000_id_upload_v3.sql` is not applied on TEST yet. Not Live until this is merged, that file is applied, and Matt checks it on TEST. This PR changes `private.validate_form` (the hosted save completeness guard), so it waits on a Rule 27 review before merge.

**What's built**

- id_upload v3 requires Identification, front and Identification, back for buyers and sellers.
- When the ID type is Passport, only the front (one image) is shown and required.
- New copies, and untouched to-do copies with no answers, use v3. Copies with saved answers stay on their current version.
- `fieldActive` and `private.validate_form` treat a `when` value that is a list as "any of these".

**What's still missing**

- Rule 27 review of the `private.validate_form` change, then merge and apply on TEST.
- Image labels "[Buyer name] ID Front/Back" are MF-071, not this item.

**Links**

- Spec: [docs/specs/mf-070-id-front-back.md](docs/specs/mf-070-id-front-back.md)

**Decisions**

- The ID task is shared, so the passport "one image" rule applies to sellers as well as buyers.
- The back field uses a `when` list (license, state ID, military ID) rather than a new `whenNot` keyword, so existing single-value `when` fields stay the same.

## ID images labeled with the person's name (MF-071)

Matt Landsberg, Portal Feedback Nov 25 2026. Tracker item MF-071.

**Status: Live on TEST.** No database file. Waiting on Matt to check it.

**What's built**

- New ID front/back uploads are stored as "{name} ID Front.{ext}" / "{name} ID Back.{ext}".
- The name is the person on that task (two buyers each get their own name).
- Sellers use the same pattern. Existing documents are not renamed.

**What's still missing**

- Not checked on TEST yet.

**Links**

- Spec: [docs/specs/mf-071-id-image-names.md](docs/specs/mf-071-id-image-names.md)

**Decisions**

- The file type (extension) is kept so the document still opens.
- The same naming is used for sellers, even though Matt only named buyers, so Documents stays consistent.

## Introduction Email To is a list of file parties (MF-066)

Matt Landsberg, Portal Feedback Nov 25 2026. Tracker item MF-066.

**Status: Live on TEST.** No database file. Waiting on Matt to check it.

**What's built**

- To on the file Email compose box is a multi-select of people on the file, shown as "Name (Role) — email".
- Introduction Email still starts with buyers, sellers, both agents, and a TC who has an email.
- An address that is not on the file can still be typed in.

**Links**

- Spec: [docs/specs/mf-066-intro-to.md](docs/specs/mf-066-intro-to.md)

**Decisions**

- This is a multi-select, not a single-select, so the current intro default of several people is kept.

## Earnest money holder dropdown (MF-063)

Matt Landsberg, Portal Feedback Nov 25 2026, including the 4:35 PM ET answers. Tracker item MF-063.

**Status: Live on TEST.** No database file. Waiting on Matt to check it.

**What's built**

- EMD held by is a dropdown: CLA Title, Listing Agent, Buyer's Agent, No EMD, Other Title Company or Attorney.
- No EMD sets the amount to $0 and the due date to N/A.
- Older typed-in holders stay until someone edits the file.

**Links**

- Spec: [docs/specs/mf-063-emd-holder.md](docs/specs/mf-063-emd-holder.md)

**Decisions**

- No extra text box for "other company name" (Matt did not ask for one).
- Obvious older wording is mapped on the screen only; the saved text is not rewritten until someone picks a list option.

## Order Status milestones complete independently (MF-068)

Matt Landsberg, Portal Feedback Nov 25 2026. Tracker item MF-068.

**Status: Building.** Has a database file. Not merged, and not Live, until a Rule 27 review (it replaces `public.rpc_tc_file_summaries` and adds `deals.milestones_done`).

**What's built**

- Each milestone can be checked or unchecked on its own.
- `deals.stage` stays as the highest completed index (or 0 if none).
- Checking Disbursed Funds closes an open order. Unchecking it does not reopen the file.
- Existing files keep a NULL set and are shown from their current stage (a Closed file with no saved set is all ten done), so the migration does not rewrite every file.

**What's still missing**

- Rule 27 review and merge. Not checked on TEST yet.

**Links**

- Spec: [docs/specs/mf-068-independent-milestones.md](docs/specs/mf-068-independent-milestones.md)
- Migration: `supabase/migrations/20261131210000_independent_milestones.sql`
- Rollback: `supabase/rollbacks/20261131210000_independent_milestones.sql`

**Decisions**

- Unchecking Disbursed Funds leaves a Closed file Closed (Matt was asked; this is the plan default).
- The TC dashboard file list uses the stored set when one exists. A file with no saved set is shown from its stage, and a Closed file with no saved set is all ten done (same as today).

---

## Agent profile auto-save and add-coordinator step (FF-111)

**How it should work.** After a Buyer Agent or Listing Agent updates My Agent Profile, the details save on their own. The first save after invite setup goes to the add-coordinator section on the profile, not Open Orders. A later edit stays on the profile. Staff and Transaction Coordinator Profile Setting is unchanged.

**Status: Building.** Tracker item FF-111, row 459. Francis Santos, Gemini notes of the Nov 23 2026 2:35 PM ET meeting (Gmail 1a20abbd6b7e823a); confirm-back 1a20af12dc3a104a; she confirmed Yes on Nov 27 2026 at 11:40 AM ET (Gmail 1a21de1d2f8fc9d5, item 8). No database file. Not Live until this is merged and Francis checks it on TEST.

**What's built**

- My Agent Profile auto-saves a valid change after a short pause and shows Saved.
- The first save (invite setup address or the one-time onboard flag) goes to `#/profile?addCoordinator=1` and scrolls to Add a transaction coordinator.
- A later agent save stays on the profile. A Processor or Transaction Coordinator save stays on Profile Setting.
- A blank required field stays on the page and shows what is missing.

**What's still missing**

- Not checked on TEST yet. Do not mark Live before that.

**Links**

- Spec: [docs/specs/ff-111-profile-autosave-add-tc.md](docs/specs/ff-111-profile-autosave-add-tc.md)

**Decisions**

- Francis, Nov 27 2026 11:40 AM ET: after saving a profile, it should save on its own and go straight to the add-coordinator screen.
- Auto-save does not change the page by itself. Only the first Save (or the invite setup Save) advances to the add-coordinator step, so an agent can still finish optional fields such as brokerage or a picture.
- The original confirm-back asked whether this is first-time only or every edit. The first-time path is the one that used to go to Open Orders; later edits stay on the profile so an agent updating a phone number is not sent away.

## Agreement acknowledgement wording (FF-112)

**How it should work.** On the Agreements tab, the three acknowledgement titles and the status pills use proper capital letters and end with a period. Existing acknowledgements still count.

**Status: Building.** Tracker item FF-112, row 460. Francis Santos, Gemini notes of the Nov 23 2026 2:35 PM ET meeting (Gmail 1a20abbd6b7e823a); confirm-back 1a20af12dc3a104a; she confirmed Yes on Nov 27 2026 at 11:40 AM ET (Gmail 1a21de1d2f8fc9d5, item 9). Database file `20261131410000_ff112_agreement_wording.sql` updates titles only and keeps version 1. Not Live until this is merged, the file is applied once on TEST, and Francis checks it on TEST.

**What's built**

- Titles: Wire Fraud Warning, Privacy Notice, and Consent to Electronic Records and Signatures.
- Pills: "Please read and acknowledge." and "Acknowledged." Staff empty cells say "Not yet."
- The TEST database titles are updated to match. Version stays 1.

**What's still missing**

- Not checked on TEST yet. Do not mark Live before the database file is applied once and Francis checks it.

**Links**

- Spec: [docs/specs/ff-112-agreement-popup-wording.md](docs/specs/ff-112-agreement-popup-wording.md)

**Decisions**

- Francis, Nov 27 2026 11:40 AM ET: fix capitals and periods on the agreement acknowledgement popups.
- Version is left at 1 so a person who already acknowledged does not have to do it again.

## Buyer wire-fraud acknowledgment wording (FF-037 / FF-057)

**How it should work.** A buyer's To-do list opens the Wire Fraud Prevention Buyer Acknowledgment with Francis's own wording: a warning callout, Our Security Policy, a DO / NEVER DO THIS table, four numbered steps for different wire instructions, and five acknowledgement bullets. The existing checkbox and Acknowledge button still record the acknowledgement. Sellers, agents and staff keep the existing Wire Fraud Warning until Francis sends their wording.

**Status: In progress.** Tracker row 543. Francis Santos, Dec 2 2026 12:47 PM ET (Gmail 1a237ded3261c780, thread 1a23289008af43d7). No database file. TEST only. Not Live until this is merged, the deploy is checked, and a signed-in buyer check passes.

**What's built**

- Buyer and co-buyer see the new title and wording on the agreement page and on the To-do row. The DO / NEVER DO THIS table stacks on a phone.
- The Acknowledge button is the signature; the Word merge field is not shown. Same agreement code and version 1, so earlier acknowledgements still count.
- Spec: [docs/specs/ff-037-buyer-wire-fraud-acknowledgment.md](docs/specs/ff-037-buyer-wire-fraud-acknowledgment.md).

**What's still missing**

- The seller wire-fraud wording, and the buyer and seller wording for Consent to Electronic Records and Signatures and the Privacy Notice, are still waiting on Francis.
- A real signed-in human buyer check on TEST is still open. In the meantime an automated check runs in the e2e-roles-test suite (`tests/e2e-roles/specs/wire-fraud-buyer.spec.js`): E2E Buyer wording, 390px stacking, Acknowledge refused while unticked, and the old Wire Fraud Warning for the seller and both agents, on the fake E2E file MD-26-99011.

**Links**

- Spec: [docs/specs/ff-037-buyer-wire-fraud-acknowledgment.md](docs/specs/ff-037-buyer-wire-fraud-acknowledgment.md)

**Decisions**

- Buyer only. Real estate agents never get this popup.
- Version stays 1 so a buyer who already acknowledged does not have to do it again.

## Start a conversation defaults To the Processor (MF-087)

**How it should work.** When a buyer or seller clicks Start a conversation, To is the file's Processor by name. There is no recipient picker. Agents and CLA staff still pick recipients as they do today.

**Status: Building.** Tracker item MF-087. Matt Landsberg, list Gmail 1a21ed5f538a0104; he confirmed the read-back on Nov 27 2026 at 5:01 PM ET (Gmail 1a21f07c5dea30c1). No database file. TEST only. Not Live until this is merged and Matt checks it on TEST.

**What's built**

- Buyer and seller Start a conversation shows a read-only To with the Processor's name.
- Send creates the conversation with only the Processor.
- If the file has no Processor, the send button is off and the modal says a conversation cannot be started yet.
- Agents, staff, typed recipients, and Share Files are unchanged.

## Bell icon messages readable on mobile (MF-086)

**How it should work.** After tapping the bell on a phone (about 390px wide, such as iPhone Chrome), the notification message is readable: the menu is fixed under the top bar, full width, and the text wraps.

**Status: Building.** Tracker item MF-086. Matt Landsberg, list Gmail 1a21ed5f538a0104; he confirmed the read-back on Nov 27 2026 at 5:01 PM ET (Gmail 1a21f07c5dea30c1). No database file. TEST only. Not Live until this is merged and Matt checks it on TEST.

**What's built**

- On screens 480px wide or narrower, the notification menu is fixed under the top bar, edge to edge, and scrolls if needed.
- Notification text wraps instead of running off the screen.
- The top bar no longer clips the open menu.

## Name a file on upload (MF-089)

**How it should work.** A buyer, seller, or agent can name a file when uploading it. If that name is already on the file (the phone image.jpg case), the portal suggests a new name such as image-2.jpg instead of blocking the upload.

**Status: Building.** Tracker item MF-089. Matt Landsberg, list Gmail 1a21ed5f538a0104; he confirmed the read-back on Nov 27 2026 at 5:01 PM ET (Gmail 1a21f07c5dea30c1). No database file. TEST only. Not Live until this is merged and Matt checks it on TEST.

**What's built**

- The upload box for buyers, sellers, and agents has a name field for each chosen file.
- A duplicate name is auto-suffixed (image.jpg becomes image-2.jpg) and the message tells the person they can rename it.
- Staff uploads still refuse a duplicate name, as they do today.
- No database file.

## Resend portal invite (MF-081)

**How it should work.** CLA staff can resend a portal invite to a buyer, seller, or agent who cannot find the original. The resend uses the existing invite send path. TEST sender rules are unchanged. This also completes the open resend-login item (Q38 / MF-020).

**Status: Building.** Tracker item MF-081. Matt Landsberg, list Gmail 1a21ed5f538a0104; he confirmed the read-back on Nov 27 2026 at 5:01 PM ET (Gmail 1a21f07c5dea30c1). No database file. TEST only. Not Live until this is merged and Matt checks it on TEST.

**What's built**

- Contacts shows Resend portal invite when that person already has a pending invite and no login, and Invite to portal when they do not.
- Either button uses create_portal_invite or resend_agent_invite, then autoSendInvite, the same path as today.
- Any logged-in CLA staff who can already invite (Processor, Preprocessor, Sales Person, Sales Team, Transaction Coordinator, Admin, Super admin) can press it. Employee logins still cannot invite.
- No database file and no change to TEST sender rules.

## Email tab Sent / Received / All filter (MF-083)

**How it should work.** The file Email tab has a Sent / Received / All toggle so the whole chain is not always shown.

**Status: Building.** Tracker item MF-083. Matt Landsberg, list Gmail 1a21ed5f538a0104; he confirmed the read-back on Nov 27 2026 at 5:01 PM ET (Gmail 1a21f07c5dea30c1). No database file. TEST only. Not Live until this is merged and Matt checks it on TEST.

**What's built**

- An All / Received / Sent toggle sits above the email list on the file Email tab.
- It works together with the existing search box.
- A thread with no messages in the chosen direction is hidden.

## Sticky file card shows Processor, Sales Person, and Source (MF-084)

**How it should work.** On the sticky file card, to the right of File Status, show the Processor name, then the Sales Person name, then the Source name.

**Status: Building.** Tracker item MF-084. Matt Landsberg, list Gmail 1a21ed5f538a0104; he confirmed the read-back on Nov 27 2026 at 5:01 PM ET (Gmail 1a21f07c5dea30c1). No database file. TEST only. Not Live until this is merged and Matt checks it on TEST.

**What's built**

- The existing sticky order header, on every tab of a file, shows Processor, Sales Person, and Source to the right of File Status.
- Names come from the fields already on the file (including MF-017 source-of-business data).
- A missing value shows as not set.

## Source of business is an identifying party (MF-082)

**How it should work.** Source of business becomes an identifying party in Parties on File Overview, replacing the right-column radio button. It shows which agent, buyer, or seller referred the business. Existing MF-017 data is kept. The person has no extra role in the transaction.

**Status: Building.** Tracker item MF-082. Matt Landsberg, list Gmail 1a21ed5f538a0104; he confirmed the read-back on Nov 27 2026 at 5:01 PM ET (Gmail 1a21f07c5dea30c1). No database file. TEST only. Not Live until this is merged and Matt checks it on TEST.

**What's built**

- The right-column Source of business radios on each party row are removed.
- A Source of business row sits in the Parties list, labeled identifying only, with the current person's name.
- Staff can change it with a select of buyers, sellers, agents, and lenders already on the file, plus Not set. A legacy or unmatched value stays selected so existing data is not cleared.
- The same sourceOfBusiness field and save path as MF-017 are used.

## Remove the Maryland question from Propose a closing time (MF-088)

**How it should work.** The Propose a closing time modal no longer asks “Will you be in Maryland at the time of closing?” (or the property's state). (Dec 2 2026: MF-112 later removed the question from every other screen too.)

**Status: Building.** Tracker item MF-088. Matt Landsberg, list Gmail 1a21ed5f538a0104; he confirmed the read-back on Nov 27 2026 at 5:01 PM ET (Gmail 1a21f07c5dea30c1). No database file. TEST only. Not Live until this is merged and Matt checks it on TEST.

**What's built**

- Propose a closing time no longer includes the in-state-at-closing question and does not save a location answer from that modal.
- (Superseded Dec 2 2026 by MF-112.) Schedule the closing and Change the scheduled closing, the Closing tab forms and the “where will you be” editor were left as they were in MF-088. MF-112 removes the question from all of them.

## Same copy icon everywhere (MF-080)

**How it should work.** The copy control on the Contacts screen matches the small copy icon used on File Overview.

**Status: Building.** Tracker item MF-080. Matt Landsberg, list Gmail 1a21ed5f538a0104; he confirmed the read-back on Nov 27 2026 at 5:01 PM ET (Gmail 1a21f07c5dea30c1). No database file. TEST only. Not Live until this is merged and Matt checks it on TEST.

**What's built**

- Contacts phone and email copy controls use the same icon, op-copy class, and copied confirmation as File Overview.
- The word “Copy” ghost buttons are removed from those cells.

**What's still missing**

- Not checked on TEST yet. Do not mark Live before that.

**Links**

- Branch: `feat/MF-087-conversation-to-processor`

**Decisions**

- Matt, Nov 27 2026 5:01 PM ET: for now it goes only to the Processor, with no picker.
- Agents keep the existing To list, including their side and the Processor.

- Branch: `feat/MF-086-bell-mobile-readable`

- Branch: `feat/MF-089-name-file-on-upload`

- Branch: `feat/MF-081-resend-portal-invite`

- Branch: `feat/MF-083-email-sent-received-filter`

- Branch: `feat/MF-084-sticky-file-card-names`

- Branch: `feat/MF-082-source-of-business-party`

- Branch: `feat/MF-088-remove-maryland-question`

- Branch: `feat/MF-080-copy-icon-match`

**Decisions**

- Matt, Nov 27 2026 5:01 PM ET: confirmed in the read-back.

## Hide Spouse information when Single (MF-098)

**How it should work.** On Seller Personal information, if Marital status is Single, the Spouse information section is not shown. If the person picks Married, Divorced, Widowed, or clears the choice, Spouse information comes back. A spouse already saved is kept.

**Status: Building.** Tracker row MF-098 (Requests row 531). Matt Landsberg, Portal Feedback Dec 1 2026, 11:26 AM ET, Gmail 1a2326dd12b46efb, Seller User item 7. Confirmed Dec 1, 3:16 PM ET, Gmail 1a23340d083262bb. No database file. Not Live until this is merged and Matt checks it on TEST.

**What's built**

- Personal information hides Spouse information while Marital status is Single, and shows it again for any other choice.
- Buyer Personal information uses the same form, so Single hides Spouse information there too. The rule is the same one section, not a second feature.
- Saving while the section is hidden does not require spouse answers and does not erase a spouse already saved.

**What's still missing**

- Not checked on TEST yet. Do not mark Live before that.
- The notes label and the notes field from the same Dec 1 list are not in this item.
- Contacts still shows a spouse that was already saved. That record is kept on purpose.

**Links**

- Spec: [docs/specs/mf-098-spouse-single.md](docs/specs/mf-098-spouse-single.md)

**Decisions**

- Matt did not say to keep the section hidden after the person changes away from Single, so it comes back.
- Do not delete saved spouse answers just because the section is hidden. The save skips the spouse write while Single, the same way a hidden follow-up question is not required, without clearing the separate spouse record.
- Related MF-042 is not a duplicate and is not part of this change.
- The shell cache stamp is 202611315200 so the Personal information form is not served from the previous copy. The stylesheet stays at 202611315100.

## Miscellaneous/Other stays selected on a phone (MF-091)

**How it should work.** A buyer on a phone who picks Miscellaneous/Other and a file can upload it. The choice stays showing. If they leave the type on Choose…, the page says so and keeps the file. Sellers and agents use the same upload. Staff can still leave the type blank.

**Status: Building.** Tracker item MF-091 (Requests row 524). Matt Landsberg, Portal Feedback Dec 1, Gmail 1a2326dd12b46efb, Dec 1 2026 11:26 AM ET. He confirmed the read-back on Dec 1 2026 at 3:16 PM ET (Gmail 1a23340d083262bb) and did not correct this item. On a phone, Miscellaneous/Other was not still showing, the file never got submitted, and it was basically deleted. No file number. No database file. TEST only. Not Live until this is merged and Matt checks it on TEST.

**What's built**

- The document type menu is next to its label, not inside it, so a phone does not drop Miscellaneous/Other.
- On a phone the upload fields are 16px so the phone does not zoom and dismiss the menu.
- Clearing the file box puts the chosen type back if the phone blanked it.
- Miscellaneous/Other, Misc, and the same words typed in the free-text box are saved as Other. A different free-text label is still saved as typed (MF-005). Naming a file on upload is unchanged (MF-089).
- A buyer, seller, or agent who leaves the type on Choose… is asked to choose one. The file stays in the list.
- Staff can still upload with no type.

**What's still missing**

- Not checked on a real phone or on TEST yet. Do not mark Live before Matt checks it.

**Links**

- Spec: [docs/specs/mf-091-phone-misc-upload.md](docs/specs/mf-091-phone-misc-upload.md)

**Decisions**

- Matt, Dec 1 2026 3:16 PM ET: this was on a phone. Miscellaneous/Other was not showing, the file never got submitted, and it was basically deleted.
- No database file. The existing list check is unchanged.

## Tighter space on task forms (MF-093)

**How it should work.** On every seller, buyer, and agent task form, the vertical space between fields is tighter. Labels, fields, and what happens when you save stay the same. File Overview, Contacts, Place Order, CRM, and other pages keep their current spacing. A staff person opening the same form sees the same tighter spacing.

**Status: In progress.** Tracker item MF-093 (Requests row 526). Matt Landsberg, Portal Feedback Dec 1, Gmail 1a2326dd12b46efb, Dec 1, 2026, 11:26 AM ET. Seller User item 2: "Tighten up the vertical space between all the fields." He confirmed on Dec 1, 2026, 3:16 PM ET, Gmail 1a23340d083262bb, answer B: "every task form - do the same for the buyer and agent sides." No database file. TEST only. Not Live until this is merged and Matt checks it on TEST.

**What's built**

- Seller, buyer, and agent task forms use the existing 8px spacing token between fields. Other forms still use 16px.
- The same forms on a phone still stack in one column, with the same field size.
- Staff Expand all and the task page use that same form, so they match.

**What's still missing**

- Not checked on TEST yet. Do not mark Live before that.

**Links**

- Spec: [docs/specs/mf-093-task-form-spacing.md](docs/specs/mf-093-task-form-spacing.md)
- Pull request: [PR 489](https://github.com/Johncoester/cla-portal-demo/pull/489)

**Decisions**

- Matt, Dec 1 2026, 3:16 PM ET: every task form, including the buyer and agent sides.
- The gap between fields goes from 16px to 8px. The gap beside fields stays 20px. Labels and inputs are not restyled.
---

## Additional instructions on the seller Forwarding address task (MF-096)

**How it should work.** On the seller Forwarding address task, under the address questions, there is an optional box labeled Additional instructions or notes. What the seller types is still there after they save and open the task again. Leaving it blank is fine. Confirm HOA does not get this box. The existing address labels stay as they are.

**Status: Building.** Tracker row MF-096 (Requests row 529). Matt Landsberg, Portal Feedback Dec 1 2026, 11:26 AM ET (Gmail 1a2326dd12b46efb), Seller User item 5. Confirmed Dec 1, 3:16 PM ET (Gmail 1a23340d083262bb). Database file `supabase/migrations/20261201130000_mf096_forwarding_notes.sql` (rollback in `supabase/rollbacks/`). Not applied. Not Live until this is merged, that file is applied on TEST, and Matt checks it. Needs a rule 27 review before merge.

**What's built**

- forwarding_address version 2 is version 1 plus an optional notes question. The other questions and their labels are unchanged.
- A new seller copy, and an untouched to-do copy with no answers, uses version 2.
- A copy that already has saved answers stays on its version, so those answers are kept.
- Saving a bad ZIP (or any other failed save) does not wipe answers already stored. The form stays on the screen.
- Buyers do not get this task. A processor can still open the seller's copy. Confirm HOA is unchanged.

**What's still missing**

- The database file must be applied once on TEST after merge. Do not mark Live before that.
- Not checked on TEST yet.
- Confirm HOA notes are MF-097, not this item.

**Links**

- Spec: [docs/specs/mf-096-forwarding-notes.md](docs/specs/mf-096-forwarding-notes.md)

**Decisions**

- Matt, Dec 1 2026, 3:16 PM ET: the notes box is on the seller Forwarding address task only.
- Same move rule as the other seller intake versions: only untouched to-do copies with no answers move. Copies with answers are not rewritten.
- Related to MF-028 and not a duplicate of it. MF-094 (existing labels) and MF-097 (Confirm HOA) are not part of this change.

## Remove the in-state question everywhere (MF-112)

**How it should work.** Nobody is asked “Will you be in <state> at the time of closing?” any more, in any state (Florida and Maryland versions alike). It is gone from Propose a closing time (MF-088), Schedule the closing, Change the scheduled closing, the “Where will you be at closing?” card on the Closing tab, and the “To do: where will you be at closing?” card on the buyer / seller overview. The seller intake question “In-state resident?” (MF-042) is a different question and stays.

**Status: Building.** Tracker row MF-112 (Requests row 536). Matt Landsberg confirmed Dec 2 2026, 10:10 AM ET (Gmail 1a2374f610c657fd), after the Matts Feed Back ticket. TEST only. No database file. Not Live until John checks it signed in on TEST.

**What's built**

- Schedule the closing and Change the scheduled closing open the same time and place window with no location question and no location answer saved from it.
- The “Where will you be at closing?” card (client and agent form, the staff table and its Edit answer window) is removed from the Closing tab. The per-side signing date, time and place forms stay, and staff still set each person's signing method on File Overview Settlement.
- The to-do card on the buyer / seller overview and the staff out-of-state banner on File Overview are removed. Both pages make fewer reads.
- The demo (mock) data no longer creates the daily reminder that asked it.

**What's still missing**

- Database: the old function `private.remind_closing_locations` (reminder text) and the saved answers in `closing_party_locations` stay as they are. Nothing in the portal or any schedule calls the function, so no reminder goes out. A later database file could remove them.
- Not checked signed in on TEST yet.

**Decisions**

- Matt, Dec 2 2026, 10:10 AM ET: “remove this anywhere (I saw Florida) in one of the forms also” and “remove it there too”.
- MF-042 (seller intake “In-state resident?”) is a different question and is not changed. MF-090 and the folders question are not part of this.

## Remove the lender phone from seller Outstanding Mortgage Information (MF-104)

**How it should work.** The seller's Outstanding Mortgage Information asks for Lender, Loan number and Type for each mortgage. It no longer asks for a lender phone. Place Order's lender phone (MF-017) is not changed.

**Status: Building.** Tracker row MF-104 (Requests row 540). Matt Landsberg confirmed Dec 2 2026, 11:20 AM ET (Gmail 1a2378f2929feda0), Seller User item 3. TEST only. No database file. Not Live until this is merged and John checks it signed in on TEST.

**What's built**

- The Phone question is gone from the first mortgage row and from "Add another mortgage" rows.
- Older answers that have a phone still open, read and save. The phone is kept with its mortgage, never shown to the seller and never checked, so a short or odd old phone cannot block a save.
- Staff Intake, staff Tasks and the finished-task read-only view show one plain line per mortgage instead of the raw saved list. Accounting > Payoffs shows the Phone column only when an older answer has a phone.
- Spec: [docs/specs/mf-104-no-lender-phone.md](docs/specs/mf-104-no-lender-phone.md)

**What's still missing**

- Not checked signed in on TEST yet. MF-105 (servicer name) and MF-106 (other mortgages Yes/No) are separate items that follow on the same form.

**Decisions**

- Matt, Dec 2 2026, 11:20 AM ET: remove the lender phone number on Outstanding Mortgage Information.
- An older phone is kept, not deleted, so Payoffs can still copy it.


## Optional "Current servicer name" on seller Outstanding Mortgage Information (MF-105)

**How it should work.** Each mortgage on the seller's Outstanding Mortgage Information has an optional "Current servicer name" next to the lender name. It does not replace the lender name and can be left blank.

**Status: Building.** Tracker row MF-105 (Requests row 555). Matt Landsberg confirmed Dec 2 2026, 11:20 AM ET (Gmail 1a2378f2929feda0), Seller User item 4. TEST only. No database file. Not Live until this is merged and John checks it signed in on TEST.

**What's built**

- A "Current servicer name (optional)" box after the lender, on the first row and on "Add another mortgage" rows. Trimmed to 120 characters.
- Staff Intake, Tasks and the read-only view show it as `Servicer X` right after the lender. Accounting > Payoffs shows a Servicer column only when a seller gave one.
- Older answers without a servicer open, read and save as before.
- Spec: [docs/specs/mf-105-servicer-name.md](docs/specs/mf-105-servicer-name.md)

**What's still missing**

- Not checked signed in on TEST yet. MF-106 (other mortgages Yes/No) follows on the same form.


## Required "Any other mortgages or HELOCs?" Yes/No on seller Outstanding Mortgage Information (MF-106)

**How it should work.** After the mortgage list, the seller answers a required Yes/No: "Are there any other mortgages or HELOCs on the property?" Nothing more is asked when the answer is Yes. Ticking "No mortgage on this property" hides it.

**Status: Building.** Tracker row MF-106 (Requests row 556). Matt Landsberg confirmed Dec 2 2026, 11:20 AM ET (Gmail 1a2378f2929feda0), Seller User item 5. TEST only. Has a database file (mortgage_info v3) and rollback: needs the CRM Bot rule 27 review before merge, then one apply on TEST. Not Live until merged, applied, deployed and John checks it signed in on TEST.

**What's built**

- `mortgage_info` v3 = v2 plus a required Yes/No select (`other_mortgages`). Only untouched to-do copies move to v3; copies with saved answers keep their version and answers.
- Migration `20261202233000_mf106_other_mortgages.sql` with drift check, readback and a guarded rollback (refuses unless v4 is the one active version and v3 exists, no-op on a second run, readback); mock `applyMortgageInfoV3` (marker 134).
- Spec: [docs/specs/mf-106-other-mortgages.md](docs/specs/mf-106-other-mortgages.md)

**What's still missing**

- Rule 27 review, merge, apply on TEST, signed-in check.

## Saving the Social Security number keeps the other answers (MF-110)

**How it should work.** On Personal information (seller and buyer), clicking "Save Social Security number" saves the number and every answer typed on the form, together, the same as "Save progress". Nothing on the screen is erased, and the answers are still there when the task is reopened. A finished task stays finished.

**Status: Merged, browser check pending.** PR 503, squash-merged Dec 2 2026, 1:44 PM ET (main 4dc4b056). Tracker row MF-110 (Requests row 541). Matt Landsberg, confirmed Dec 2 2026, 11:20 AM ET (Gmail 1a2378f2929feda0), file FL-26-97545. TEST only. No database file. Not Live until John checks it signed in on TEST.

**Cause.** The "Save Social Security number" button saved the number alone and then reloaded the form from the server. Answers typed since the last save had never been sent, so the reload showed them empty. The activity log on FL-26-97545 shows the same pattern (Social Security number saved at 9:07 AM ET with no progress save before it). The number's database function does not touch the answers.

**What's built**

- The button now runs the same save as the form's Save progress button: answers, the Spouse section and the number go together. A finished task is saved as "keep complete".
- A bad number, a bad email or a bad phone leaves everything typed on the screen, shows the message, and does not reload.
- The buyer form uses the same code, so it is fixed too.

**What's still missing**

- Not checked signed in on TEST yet. File FL-26-97545 has no tasks left on TEST, so the check uses a fresh seller file.

**Decisions**

- Matt, Dec 2 2026, 11:20 AM ET: "All completed fields were erased after the social security number was saved." All fields should save.

## Unread email stands out on the file Email tab (MF-101)

**How it should work.** On a file's Email tab, a message you have not opened is easy to spot: a stronger color, the word “Unread” on the row, and an Unread choice next to All / Received / Sent that shows only unread messages.

**Status: Building.** Tracker row MF-101 (Requests row 539). Matt Landsberg confirmed Dec 2 2026, 11:20 AM ET (Gmail 1a2378f2929feda0), after the Matts Feed Back ticket. TEST only. No database file. Not Live until John checks it signed in on TEST.

**What's built**

- Unread rows (MF-079) have a stronger blue-grey background, a thicker left bar and a darker sender name. The old small “New” tag is replaced by an orange “Unread” tag.
- An Unread choice sits next to All / Received / Sent (MF-083). It works with the search box and uses the messages already loaded: no extra page calls.
- Opening a message (Show message) still marks it read: its tag goes away and the “N unread” count drops. A message you just opened stays on screen until you change the filter.
- If nothing is unread, the Unread choice says “No unread email on this file.”
- Everyone who can see the file Email tab gets it (Processor, Preprocessor, Sales Person, Sales Team, Transaction Coordinator, Admin, Super admin).

**What's still missing**

- Not checked signed in on TEST yet. The Messages page (portal messages) and the Open Orders unread numbers are not changed.

**Decisions**

- Matt, Dec 2 2026: “yes” to an “Unread” tag on each unread email and an Unread filter next to Sent / Received.
- The Unread choice is a fourth radio button in the same group, so only one of All / Unread / Received / Sent applies at a time.

## Seller Personal information: no forwarding address question (MF-108)

**How it should work.** The seller's Personal information task no longer asks for a forwarding address. The seller still gives it in the separate Forwarding address task. Buyers are unchanged: they stopped seeing the question in MF-074.

**Status: Merged + SQL applied on TEST (PR 507, Dec 2 2026), browser check pending.** Tracker row MF-108 (Requests row 544). Matt Landsberg, confirmed Dec 2 2026, 11:20 AM ET (Gmail 1a2378f2929feda0; ticket from Matts Feed Back). TEST only. Database file `supabase/migrations/20261202185000_mf108_seller_personal_no_forwarding.sql` (rollback in `supabase/rollbacks/`), applied once on TEST after the CRM Bot review (rule 27) and the merge. Not Live until John checks it signed in.

**What's built**

- personal_info v11 is v10 without the forwarding_address question (50 questions). Nothing else on the form changes.
- Same publish rule as MF-074: only untouched to-do copies with no answers move to v11. A copy with saved answers keeps its version and its saved forwarding address.
- The seller Forwarding address task, the seller "In-state resident?" question (MF-042) and the "Leaving town before closing?" question (MF-109) are not touched.

**What's still missing**

- Not applied on TEST yet. Not checked signed in yet.
- Seller copies that already have answers still show the question until they are opened on a new copy. Nothing is deleted.

**Decisions**

- Matt, Dec 2 2026, 11:20 AM ET: "yes" (seller side only; the buyer one was already done).

## Personal information: no "Leaving town before closing?" question (MF-109)

**How it should work.** Neither the seller's nor the buyer's Personal information task asks "Leaving town before closing?" any more. The "Travel dates" question only ever appeared under it (when the answer was Yes), so it is gone too.

**Status: Building, PR open, waiting for the CRM Bot review (rule 27).** Tracker row MF-109. Matt Landsberg, confirmed Dec 2 2026, 11:20 AM ET (Gmail 1a2378f2929feda0; ticket from Matts Feed Back). TEST only. Database file `supabase/migrations/20261202215000_mf109_personal_no_leaving_town.sql` (rollback in `supabase/rollbacks/`), not applied until the review and the merge. Not Live until it is applied on TEST and John checks it signed in.

**What's built**

- personal_info v12 is v11 without leaving_town and travel_dates (48 questions). Nothing else on the form changes.
- Same publish rule as MF-108: only untouched to-do copies with no answers move to v12. A copy with saved answers keeps its version and its saved answers.
- Not touched: the seller "In-state resident?" Yes/No (MF-042), the Forwarding address task, and every other question.

**What's still missing**

- Not applied on TEST yet. Not checked signed in yet.
- Copies that already have answers still show the question until a new copy is opened. Nothing is deleted.

**Decisions**

- Matt, Dec 2 2026, 11:20 AM ET: "yes" to removing Leaving town from seller and buyer Personal information, and its travel-dates follow-up if it only appears under that question (it does).

## Seller: Agreements first, under one link (MF-102)

**How it should work.** On the seller's To-do list and on the seller Overview, every agreement still to acknowledge sits under ONE link at the top (“Read and acknowledge your 3 agreements”). It opens the Agreements page, which lists them all. All other tasks stay open to start, as before. Seller only: the buyer keeps one row per agreement.

**Status: Building.** Tracker row MF-102. Matt Landsberg confirmed Dec 2 2026, 11:20 AM ET (Gmail 1a2378f2929feda0), after the Matts Feed Back ticket. TEST only. No database file. Not Live until John checks it signed in on TEST.

**What's built**

- To-do list (seller): the “Agreements to acknowledge” box shows one link while two or more agreements are left, and names the agreement when only one is left.
- Overview (seller): “Your outstanding tasks” lists that one Agreements row first, then the other tasks. The count on the To-do list tab counts it as one.
- No extra page calls: the agreements are already read on both pages.

**What's still missing**

- An automated signed-in check runs in the e2e-roles-test suite (`tests/e2e-roles/specs/seller-agreements-tasks.spec.js`, on the fake E2E file MD-26-99011). A human check is still open. MF-103 (take the seller to My Tasks after the last agreement) is a separate item.

**Decisions**

- Matt, Dec 2 2026, 11:20 AM ET: “Should the Agreements just be listed first, with the other tasks still open to start?” “yes”.

## Message CLA Title on a file with no Processor yet (MF-111)

**How it should work.** A buyer, seller, buyer agent or listing agent can write to CLA Title on a file that has no Processor assigned yet. The message goes to the file's own inbox, not to one person. CLA staff who can open the file see it. Once a Processor is assigned, they see the same conversation, with nothing lost.

**Status: Building.** Tracker row MF-111 (Requests row 542). Matt Landsberg confirmed Dec 2 2026, 11:20 AM ET (Gmail 1a2378f2929feda0) and answered at 12:23 PM ET (Gmail 1a237c8bc03146e6). TEST only. Spec: [docs/specs/mf-111-file-inbox.md](docs/specs/mf-111-file-inbox.md). Database file `supabase/migrations/20261202210000_mf111_file_inbox_thread.sql` (with rollback). Not Live until it is applied on TEST and checked signed in.

**What's built**

- Start conversation (Messages for a buyer or seller, Inbox for an agent) no longer stops with "This file has no Processor yet". A buyer or seller sees "To CLA Title (file inbox)". An agent gets a "CLA Title inbox for this file" choice next to the people list.
- The sender is the only person on the conversation. Nobody else on either side of the order can read it.
- Processor, Preprocessor, Admin, Super admin and Transaction Coordinator already read every conversation on a file, so they see it in the file's Inbox. They can open it and reply; the first reply puts them on the conversation.
- When a Processor is assigned, they are added to the file's inbox conversations. Their Inbox shows them as unread and later messages notify them like any other conversation.
- The sender sees "CLA Title (file inbox)" as the other party until someone from CLA joins.

**What's still missing**

- No one is notified when the message is sent. The existing message notification only reaches people on a conversation, and nobody from CLA is on it yet. Matt did not name a person to notify, so none was added.
- A Sales Person or Sales Team login does not see these conversations. They are view-only and read only conversations they are on, same as every other conversation today.
- Share Files and "message the Processor about a task" still need a Processor. They were not part of this request.

**Decisions**

- Matt, Dec 2 2026: "Can the message just go to a general file inbox - not assigned to a particular processor?" and "apply to buyers and agents too".
- The existing rules for who can start, read and answer a conversation are not changed. This adds a separate start function (only while the file has no Processor), a flag on the conversation, and the Processor-join trigger.

## Seller: after the last agreement, go to My Tasks (MF-103)

**How it should work.** When a seller acknowledges the last agreement still waiting, the portal takes them to My Tasks by itself, so they see what to do next. There is no button and no extra step. Sellers only: buyers, agents and CLA staff stay on the Agreements page as before.

**Status: Building.** Tracker row MF-103. Matt Landsberg confirmed Dec 2 2026, 11:20 AM ET (Gmail 1a2378f2929feda0): “automatically”. TEST only. No database file. Not Live until John checks it signed in on TEST.

**What's built**

- Agreements page: acknowledging the last agreement as a seller opens My Tasks with a short thank-you message. Earlier agreements still refresh the page in place.
- No extra page calls: the page already knows how many agreements are left.

**What's still missing**

- An automated signed-in check runs in the e2e-roles-test suite (`tests/e2e-roles/specs/seller-agreements-tasks.spec.js`, on the fake E2E file MD-26-99011). A human check is still open.

**Decisions**

- Matt, Dec 2 2026, 11:20 AM ET: “Should we take the seller to My Tasks automatically, or show a message with a Go to My Tasks button?” “automatically”.
- A seller who opens the Agreements page when everything is already done is not moved; only finishing the last agreement moves them.

## Buyer and agent tasks: no "agent filled this in" note on tasks they filled in themselves (MF-107b)

**How it should work.** Same rule as MF-107 for seller tasks: the note "Your agent filled this in for you. Please check the answers and correct anything that is wrong." shows on a buyer's own task, or on an agent's own form task (Commission information), only when someone other than the task owner saved it. Seller wording and behaviour are unchanged.

**Status: In review.** Tracker row MF-107b. Source: Matt Dec 16 reply, Gmail 1a27fd4d1748cf07 (via Matts Feed Back): "yes". TEST only. No database file (SQL: No).

**What's built**

- agentFilledNote in js/pages/dealtaskform.js now compares against the real owner (ownerId, else ownerProfileId, else the signed-in viewer) for every own task, not only seller tasks.
- The separate agent task pages (Confirm Client Contact Information, Schedule the Settlement) never showed this note or any filled-by note, so nothing changed there.
- No extra page calls. Cache stamp 202612171115 on the task form and the files that load it.

**What's still missing**

- Not merged, not on TEST. Signed-in check on TEST still to do after merge.

## Seller: no "agent filled this in" note on tasks the seller filled in (MF-107)

**How it should work.** The note “Your agent filled this in for you. Please check the answers and correct anything that is wrong.” no longer shows on a seller task the seller saved or completed themselves (Matt first saw it on Upload Identification). It still shows on a seller task that someone else, such as the agent, really filled in.

**Status: Building.** Tracker row MF-107. Matt Landsberg confirmed Dec 2 2026, 11:20 AM ET (Gmail 1a2378f2929feda0): “on any task filled in”. TEST only. No database file. Not Live until John checks it signed in on TEST.

**What's built**

- Cause: on the live portal a task row carries its owner as `ownerProfileId`, not `ownerId`, so the page's test “saved by someone other than the owner” was always true once anything was saved. Seller tasks now compare against the real owner (or the signed-in seller, who owns their own copy).
- Seller tasks only. No extra page calls.

**What's still missing**

- Buyer and agent tasks keep the old check, so a buyer who filled their own task can still see the note. Questions for Matt: (1) should the same fix apply to buyer and agent tasks? (2) what should the seller see when an agent really did fill a task (keep the note as is, or something else)?
  - Update MF-107b (Dec 16 2026): Matt answered yes to question (1), so buyer and agent form tasks now use the seller rule. See MF-107b below.
- An automated signed-in check runs in the e2e-roles-test suite (`tests/e2e-roles/specs/seller-agreements-tasks.spec.js`, on the fake E2E file MD-26-99011). A human check is still open.

**Decisions**

- Matt, Dec 2 2026, 11:20 AM ET: “Should we remove that message only on Upload Identification, or on any task the seller filled in?” “on any task filled in”.
- Matt did not say what should happen for an agent-filled task or for buyer and agent tasks. Nothing was invented for those: the note stays exactly as it was.

## Portal startup and sign-in speed (PORTAL-BOOT-SPEED-1)

**How it should work.** A full reload shows signed-in content in 1–2 s (CRM Home 1.5 s) and a tab switch in under 0.87 s, for every role. The portal starts its data layer while the rest of the code downloads, and once the server has confirmed who is signed in it keeps that person and profile in memory for the tab, re-checking with the server in the background on every navigation. RLS on every read stays the real gate.

**Status: Partial.** Leader, for John Coester (target 1–2 s reloads, under 1 s tab switches). On TEST (PR 522). Tab switches continue in PORTAL-TAB-SPEED-1 below.

**What's built**

- Early import of the data layer and the pinned Supabase client from index.html; the page for the address starts loading during the sign-in check.
- Kept identity per tab: dropped on sign-out, a session-less auth event, a different person, profile save, password change, demo view changes, user/role/module admin changes; a background `getUser` re-check redraws on any change. Demo views are never kept.
- `getUser(token)` so the sign-in check no longer queues every other read behind it; unread counts use the confirmed person.
- The ZIP centroid table (766 KB) loads only when an office distance is needed.
- CRM Home reads call reminders, the Gmail banner and the charts at the same time.
- Measured (fake Supabase, throttled headless Chrome): Admin cold CRM Home 2620 → 1600 ms, Home→Leads 1616 → 706 ms, Leads→Home 1102 → 349 ms, cold file page 3997 → 2281 ms, file Overview→Tasks 1152 → 366 ms. Every role: [docs/perf/boot-speed-2026-12-03.md](docs/perf/boot-speed-2026-12-03.md).
- Spec: [docs/specs/portal-boot-speed.md](docs/specs/portal-boot-speed.md).

**What's still missing**

- CRM Leads reads its settings, leads, accounts and views one after another (about 0.35 s left on Home→Leads).
- The client Tasks tab reads agreements, acknowledgements and documents one after another (Client-Buyer/Seller tab switch 1.5 s).
- A Super admin's active demo view (View-as) is never kept, so its tab switches stay about 1.3–1.8 s (demo accounts without View-as are fast).
- Cold file page is about 2.1–2.6 s; about 0.6 s of module waterfall remains before the first sign-in request.
- A signed-in TEST browser check after merge.

**Decisions**

- Leader, Dec 3 2026: the kept identity lasts at most 10 minutes and its profile is re-read at most every 30 s; a revoked session or role change shows up on the next navigation's background check.

## Staff document read fast path (PORTAL-DOC-READ-FAST-1)

**How it should work.** A documents read by an active admin, Processor, Sales Team or Transaction Coordinator (or a Super admin viewing as one) no longer walks every document in the portal; everyone else reads exactly as before.

**Status: In progress.** Leader, for John Coester (TEST, Dec 3 2026: a file's documents read is 145 ms in the database, 202-386 ms through the API, for 4 documents). Database file plus rollback, rule 27 review. TEST only.

**What's built**

- `private.document_reader_sees_all()` and `documents_select` = fast path OR the full read. Migration `20261204010000_document_read_staff_fast.sql`, rollback beside it.
- Scratch Postgres at TEST volume: 28 viewer cases identical before/after, rollback identical, Super admin file read about 200 ms → under 2 ms.
- Spec: [docs/specs/portal-doc-read-fast.md](docs/specs/portal-doc-read-fast.md).

**What's still missing**

- Apply once on TEST after merge, md5 check, API timing.
- Clients and agents still pay the full walk (about 330 ms at TEST volume); separate change.

## Outside users' document read, scoped to their files (DOCS-READABLE-IDS-TIMEOUT)

**How it should work.** A client, agent or other person who is not staff reads exactly the same documents as before, but the database no longer works out the access rules for every document in the portal first. It looks only at documents on files the person is on (and documents with no file), and works out their role on a file once per file instead of once per document.

**Status: In progress (PR open, not merged).** Leader investigation Dec 4 2026, tracker row 579. Database file plus rollback; the CRM Bot's rule 27 review is required before merge. TEST only, applied once after merge.

**What's built**

- `private.readable_document_ids()` rewritten inside (same signature, same result): scope the first step to the reader's files, per-file roles, per-file-and-uploader side. Migration `20261204201500_document_read_scope_walk.sql`, rollback beside it (both drift-guarded by the function body's md5).
- Test `test/test-doc-read-scope-walk.js` (scratch Postgres at TEST volume plus a 5,000-document file): 28 viewer cases identical before and after through the documents rule and through the function; rollback identical; a Client-Buyer reading one file about 480 ms → 34 ms (336,000 → 7,700 page reads).

**What's still missing**

- Review, merge, apply once on TEST, md5 check, then re-time through the API.
- A person who is on a file with thousands of documents still checks each of that file's documents (about 8x cheaper than before, not free).

## Portal tab-switch speed (PORTAL-TAB-SPEED-1)

**How it should work.** Every tab switch and action takes under 1 s for every role. Moving between a file's tabs reuses what was already read for that file and person (for 30 s, dropped by any save), reads that do not depend on each other run together, the bell count no longer holds the page, and the code of the common file tabs loads while the browser is idle.

**Status: In progress.** Leader, for John Coester (TEST after PR 522: file tabs 1.0–2.6 s, CRM tabs 0.9–2.5 s, note save 1.1 s). TEST only. No database file, RLS unchanged.

**What's built**

- Checks that change nothing (fee fill-in when a file opens, email badge, Gmail banner, notification subscription, voice check) no longer count as saves, so a tab switch keeps the file reads and the sidebar file list.
- Parallel reads: file email badge, folders and their counts (one documents read instead of two), agreements, Edit order staff lists, file overview Gmail list, Documents party list; client/TC tab headers read while the tab draws.
- Agreements once per person and file; "your agent" with the bell count; the bell count drawn from the last known value and repainted.
- Tab code (Tasks, Documents, Messages, Contacts) loads while idle.
- CRM Bot review (rule 27) fixes: the kept bell count is only used when nothing was saved since (Mark all read / opening a notification wait for the new count); View-as (viewed person, role, end time) is part of the carry owner, so any View-as change, its expiry or a start/stop in another tab drops all carried reads, and nothing is carried while View-as is on.
- Measured (fake Supabase, 110 ms latency, TEST-like 0.9 s bell count): Super admin file tabs 1.04–1.07 s → 0.15–0.28 s, Client-Buyer 0.92–1.17 s → 0.24–0.26 s, CRM tab switches 0.92–0.94 s → 0.25–0.51 s, Open Edit order 0.67 → 0.31 s. [docs/perf/tab-speed-2026-12-03.md](docs/perf/tab-speed-2026-12-03.md)
- Spec: [docs/specs/portal-tab-speed.md](docs/specs/portal-tab-speed.md).

**What's still missing**

- CRM Leads (5 reads in a row) and Deals (4 in a row): CRM Bot area.
- The bell count (demo_scope policy, can_access_deal per row) and the documents policy (readable_document_ids) are slow in the database; needs SQL, not done.
- A note save is 4 writes/reads in a row (about 0.6 s in the rig); unchanged.
- A signed-in TEST browser check after merge.


## Demo mode boot (DEMO-MODE-BOOT-1)

**How it should work.** A Super admin picks Demo mode > a seeded demo person and sees the portal as that person (their name, role, menus and demo files) with a "Viewing as" banner and "Back to my account". Nothing can be changed while viewing. Back to my account, or the 30-minute end, returns to the Super admin's own portal.

**Status: In review.** Leader, for John Coester (Dec 3 2026, after the Super admin login kept returning to the sign-in page at about 7:03–7:30 PM ET right after Demo mode > Sam Demo). PR: fix/demo-mode-boot. No database file.

**What's built**

- Cause: during a demo view the server's my_profile answers for the demo person (effective_uid), but since Nov 8 the sign-in check required that profile to have the signed-in id, so every page load gave up and went to the sign-in page until the view ended 30 minutes later. Other accounts were not affected.
- The demo person's profile is now accepted only when this signed-in user's own demo status is active and names them as the actor and this person as the target. No active demo, another target or another actor is rejected as before; an ended demo falls back to the real account.
- All sign-in, navigation, carried-read and session keys stay on the signed-in id; PR 523's View-as carry owner (viewed person, role, end time) still drops carried reads on start, stop, expiry or another tab.
- Writes stay blocked by the server (view_as_readonly); this change adds no write path.
- Spec: [docs/specs/demo-mode-boot.md](docs/specs/demo-mode-boot.md).

**What's still missing**

- A signed-in TEST browser check after merge (Demo mode > Sam Demo, reload, a tab switch, Back to my account).

## Documents tab speed (PORTAL-DOCS-PAGE-1)

**How it should work.** A file's Documents tab reads 100 documents at a time and draws them in small slices, with Show more for the next 100. Folder numbers and the overview's document number are count queries, so they are right on files with more than 1,000 documents.

**Status: In progress.** Leader, for John Coester (TEST: MD-26-99001 has 5,145 documents; the tab took 670–760 ms with one 570–590 ms drawing task, and the documents read on a reload took 1,072 ms). TEST only. No database file, RLS unchanged.

**What's built**

- Paged All files, Received and Sent (server filters), first 20 rows with the page and the rest in slices of about 20 ms or less, Show more, and search/sort that read the rest first.
- List columns only. Count queries for the folders and the overview. One click handler per table.
- Spec: [docs/specs/portal-docs-page.md](docs/specs/portal-docs-page.md).

**What's still missing**

- The Folders tab and its Move form still read the full list. A signed-in TEST check after merge.

## Portal reload speed (PORTAL-RELOAD-SPEED-1)

**How it should work.** A reload (F5) of a file page reads in fewer rounds: the voice check no longer holds the page, reads that do not depend on each other run together, the same read is not sent twice, and the fee fill-in check runs after the page is drawn.

**Status: In progress.** Leader, for John Coester (TEST: file reload 1.6–2.4 s, CRM Home 1.5–2.4 s; target 1–2 s). TEST only. No database file, RLS unchanged.

**What's built**

- Voice check off the page's critical path (the shell still waits for it); role access read once; HR employee row with the HR role; one shared Gmail list call (in flight only, per person and file).
- Parallel: agreements + acknowledgements + status, underwriter splits + log, update requests and shared access with the file check, coordinators + staff profiles, agent fees with the task list. Fee fill-in after first paint.
- Measured (rig at TEST latency): file reload drawn 1729 → 1554 ms, 1735 → 1515 ms; 42 → 40 reads.
- Spec: [docs/specs/portal-reload-speed.md](docs/specs/portal-reload-speed.md).

**What's still missing**

- CRM Home and Leads read rounds (CRM Bot area). The second sign-in/profile chain seen on TEST reloads. Preflights (infrastructure). A signed-in TEST check after merge.

## Tab import retry (TAB-IMPORT-RETRY-1)

**How it should work.** Opening a file tab (including landing directly on Documents) retries a failed module load the same way route scripts already do: three tries, waiting 200 ms then 600 ms. A quiet background warm of another tab stays silent if it fails, and the next real open tries again instead of reusing that failure.

**Status: In progress.** Leader, for John Coester. TEST only. No database file, RLS unchanged.

**What's built**

- File tab loads (`prefetchDealTab`, including the current-tab wait) go through `importWithRetry`.
- The older buyer file page does the same for its tab import. CRM header search and create use the same helper. CRM and Library routes already went through the route retry.
- Spec: [docs/specs/tab-import-retry.md](docs/specs/tab-import-retry.md).

**What's still missing**

- A signed-in TEST check after merge (a transient 503 on `file-open.js` during a Documents open should recover, or a later open should).

## Dashboard reload speed (PORTAL-DASHBOARD-RELOAD-1)

**How it should work.** A reload of the Admin dashboard reads only what it draws, all at once, and starts those reads with the page script, instead of walking the Users directory, the Teams list and a 300-row activity log one table at a time. Users and Teams pages send their reads together. Every other role's dashboard reads and draws exactly as before.

**Status: In progress.** Leader, for John Coester. TEST only. No database file, RLS unchanged.

**What's built**

- Slim Admin overview read (`js/data/admin-overview.js`): counts and names from one `profiles` read, teams with members, eight newest user changes. Slim Admin dashboard read (no closed count, roles or processors).
- Boot-time start in `app.js`, shared for one navigation, keyed to the signed-in person and View-as state.
- `directory()`, `listTeams()` and the Activity page's two log reads run together.
- Measured (rig at 110 ms): Super admin dashboard reload drawn 1486 → 761 ms; reads 30 → 18. Other roles unchanged.
- Spec: [docs/specs/portal-dashboard-reload.md](docs/specs/portal-dashboard-reload.md).

**What's still missing**

- A signed-in TEST check after merge. The per-file task counts still follow the open-files read (they need the file ids).

## Place Order and Commission task speed, round three (SPEED-PLACE-ORDER, SPEED-COMMISSION-TASK)

**Status: In progress (PR open, not merged; needs a signed-in TEST re-measure).** Source: the Test Bot's measure at stamp 0610 (super admin on TEST, median of 3): Place Order 3.56 s from a click and 2.12 s on reload, Listing Commission 1.30 s, Buyer Commission 1.29 s. Targets: tab or click under 1 s, reload 1 to 2 s. No database file.

**What's built**

- Place Order: the people directory (the one slow read, 34 kB) starts before the page opens: with the route (before sign-in is confirmed), on the Orders page about 0.8 s after it draws, and when the Place Order button is pointed at, touched or focused. Place Order uses that start once, within 90 seconds, for the same person and state. A save, a sign-out or View-as drops it. Any failure just reads again.
- Place Order: the five staff-login reads (directory staff, sales, processors, preprocessors, closers) are one `profiles` read, each list keeping its own filter and its own fallback. `profiles` reads on open: 6 to 2.
- Commission task: the task row, the file's people, the template and the saved answers start with the route (`warmFile`), and Agent fees, the agent's note and the saved wire default start as soon as the row says it is an agent Commission task. The page's own asks use them once (8 seconds). The file's people are read once for the Tasks tab and the task (was twice).
- Test: `test/test-speed-0670.js`. `test/test-place-order-parallel-reads.js` expectations changed from 8 requests to 4 (rule 5, explained in the PR).

**What's still missing**

- A signed-in TEST re-measure after merge. `contact_directory` itself (about 1.95 s on TEST) is not changed here; a server-side speed-up is a database change (rule 27) and is a follow-up.
- Decisions not taken: whether Cancel clears the saved Place Order draft (deliberate since a0a14368, Matt's call) and whether the file sidebar counts load later.

## Place Order and Commission task speed, round four (stamp 0720)
- Test Bot at 0670: Place Order click 1.93 s (contact_directory 1.27 s is the whole wait); hover did not warm; Orders called contact_directory twice; the Listing Commission task read the file twice and ran file-wide background loads next to the form.
- Place Order: the whole people list is one kept read (90 s, same person, View-as state and write count). The Orders idle start, the button hover, the route and Place Order itself share it. The route no longer starts a separate raw directory read.
- Cause of the Orders double read: the Orders unread-mail badges (`orderMailUnread`, and other badge/TC-only reads) were treated as writes by the write wrapper, which dropped the early people list. They are read-only now.
- Place Order reload: the "who can I see" profiles read and contact_types start as soon as the directory answers, overlapping the sign-in check. They need the directory rows, so they cannot start before it without a database change (PR 585).
- One task page (tasks/<id>), every role: the route and app.js no longer start the whole task list or the file header ahead of the task; an outside user opens on the file header like staff (the task page reads its own parties). File-wide background loads (tab-count overview, fee fill-in check) wait until the form is painted.
- Test: `test/test-speed-0720.js`. `test/test-speed-0670.js` expectations changed for the kept (shared) people list (rule 5, explained in the PR). No SQL.
- Follow-up before merge (Dec 8 2026): a buyer or seller on one task page now gets the file's parties for the client tab header's lender check when the header has none, so a lender that is only a contact on the file is detected and the To-do count matches main. Test in `test/test-speed-0720.js` (fails without the fix: To-do 1 vs 0). Also checks that the kept people list is read fresh after a contact edit, add, View-as start/stop and sign-out with another person.

## Commission task and Place Order speed, round five (stamp 0740)
- Test Bot at 0720 (super admin): Place Order from Orders 0.30 s, hover then click 0.21 s, reload 0.69 s, Buyer task 0.96 s, Listing task 0.84 s. Left: the Listing Commission task read tasks, deals, deal_contacts and deal_entities twice, the first Place Order open after a reload was about 1.3 s, and Cancel does not clear the saved draft.
- Cause of the duplicates: round four moved the file-wide tab badges (`rememberCounts`) to after the form paints, but they still called the full overview read, which re-reads the whole file (deals, deal_contacts, deal_entities, deal_file_titles, deal_sales_list, deal_source) next to the copy the page already made from the file header. The 0720 test stopped at the form, so it never saw this second pass. On one task page the badges now use `readTabCounts` (counts only): the file header the page already read (shared), the task list, document count, threads and mail. It skips the people, entities, sales and source reads and the processor-contact and author-name reads, and gives the same five counts as the full overview (tested for every role). An overview already kept for the file (30 s) is used as it is.
- The task's parties (names, `deal_entities`) were asked for only after the task, its template and its answers had been read (a chain). They now start with the route, next to the task read, and share its `deal_contacts` read (the Tasks list's viewer check shares it too, instead of a second `deal_contacts` for agents and clients). The Buyer task had no duplicates but the same chain.
- First Place Order open after a reload: it was five script loads in a row (the page, its 11 helpers, then three more levels, 18 files) and then a second staff-logins read. Both are now ahead of the click: the Place Order script files are fetched once after the first page paints for a person who can place orders (and when the button is pointed at, touched or focused), and the staff-logins read is kept for 90 seconds like the people list (same person, View-as state and write count; a save, sign-out or View-as change drops it). Script files only; no new data call.
- Cancel and the saved Place Order draft: not changed. The draft is kept on purpose when the person leaves the page (any click outside the form saves it, and Cancel is a link out of the form); it was added in a0a14368 and no ticket in the repo says Cancel should clear it. Reported for John / Matt to decide.
- Test: `test/test-speed-0740.js`. `test/test-speed-0720.js` has one source-text pin changed (rememberCounts now passes `{ light: true }`; rule 5, explained in the PR). No SQL.

## Commission information: Brokerage and License ID optional (FF-121)

**How it should work.** On the agent's Commission information task, Brokerage and License ID are optional. The agent (buyer agent or listing agent) can complete the task with either or both left blank. The questions stay on the form; only the required star and the "is required" check go away. Everything else on the task is unchanged, including the required "How should we send your commission?" question.

**Status: Built, not yet live.** Tracker row 607. Francis Santos, Dec 9 2026 6:28 PM ET (Gmail 1a25d2326bf0e5eb); confirmed for both agents Dec 10 2026 9:10 AM ET (Gmail 1a2604aa805ad7bb, "Yes please thanks").

- The required flag of Brokerage and License ID is cleared in every commissions template version in the database (database file `supabase/migrations/20261210180000_ff121_commission_brokerage_license_optional.sql`, rollback in `supabase/rollbacks/`). No new template version, no task is moved, no answers change.
- Sample data (`js/data/templates.js`) matches, and stored sample data is relaxed on load.
- Spec: [docs/specs/ff-121-commission-optional.md](docs/specs/ff-121-commission-optional.md)

## Joke: one-time fake broken screen for Matt (TEST only)
- **Status:** Built (PR open). Asked by John Coester, Dec 10 2026: make Matt's login look like the system crashed, like a broken screen. No tracker row (John's own joke).
- **What's built:** after Matt Landsberg signs in on testportal.clatitle.com (or local dev), a full-screen cartoon cracked-glass overlay with a silly fake fatal error shows once per browser. After about 5 seconds it flips to "Just kidding, Matt! Nothing is broken. Love, John" with a Close button. Close (X) and Esc work from the start.
- **How it is limited:** only Matt (TEST profile d02722a1-582b-42c0-b3d1-28d25adb758d / mlandsberg@clatitle.com, signed-in id, not a demo-view target), only TEST/local hosts, once per browser via localStorage `cla-portal:matt-joke-broken-screen:<id>`. No database change, no network calls; other users never download the joke file.
- **Missing:** nothing. To see it again in a browser, clear that localStorage key.

## Place Order: Source of business radio always clicks (MF-136)
- **Status:** Built (PR open). Tracker row 619. Matt Landsberg, confirmed Dec 9 2026 5:39 PM ET (Gmail 1a25cf69c1565146): "clicking the Source of business radio button does nothing".
- **Cause:** each Source of business radio stayed disabled until a person was picked from the list. A buyer, seller, agent or lender typed on the row (saved as a new contact when the order is placed, FF-049 / MF-046) could never be marked, and clicking an empty row did nothing at all.
- **What's built:** every visible radio clicks. A typed person can be marked; when the order is placed their new contact is saved first and the mark moves to them. Clicking a row with nobody on it says "pick or type the seller on that row first" and puts the cursor in that row. Refinance still hides the seller and agent radios. Edit order (the select on the file's Parties) is unchanged.
- **Missing:** nothing. Test: `test/test-mf-136-source-radio.js`. No SQL.
## Contacts: Resend portal invite on newly opened files (MF-113)
- **Status:** Built (PR open). Tracker row 620. Matt Landsberg, confirmed Dec 9 2026 5:39 PM ET (Gmail 1a25cf69c1565146; repeat of Dec 2 #2): "Ok, I don't see it on newly opened files. Add it."
- **Cause:** "Invite to portal" / "Resend portal invite" (MF-081, PR 474) only showed for a person with no portal login, because an account invite is refused for someone who already has one. On a new file most agents and repeat clients already have a login, so their rows had no button.
- **What's built:** on File > Contacts every buyer, seller, buyer agent, listing agent and agent TC row now has "Resend portal invite" for CLA staff who can invite (Processor, Preprocessor, Sales Person, Sales Team, Admin). No login: the MF-081 account invite, unchanged. Already has a login: one email "Your CLA Title portal link for <file number>" with the file's link and how to sign in, from testportal@clatitle.com through the outbox (database `public.resend_portal_access`, file `supabase/migrations/20261211070000_mf113_portal_access_resend.sql`). An unsent "added to order" email for the same person and file is replaced, so they get one email. A second press within a minute is refused; closed and cancelled files get nothing; no password, code or wire details are in the email. Like the e-sign emails and account invites it is not held by the TEST retry-safe guard (that guard is why the "added to order" email never reached Matt's logins on TEST).
- **Deploy:** apply the SQL file once on TEST, then redeploy `outbox-send` (its sender rule now includes `portal_access`).
- **Missing:** nothing. Tests: `test/test-mf-113-resend-portal-invite.js`, `test/test-mf-113-portal-access-sql.sh`.

## Place Order: portal invite every time a file is opened (MF-137)
- **Status:** Built (PR open after MF-113). Tracker row 621. Matt Landsberg, confirmed Dec 9 2026 5:39 PM ET (Gmail 1a25cf69c1565146): send the portal invite every time a file is opened for a user, including people who already have a portal account ("they want easy access to login and likely won't be able to find the prior link or know the URL").
- **What's built:** when Place Order opens a file (not Save draft), every buyer, seller, buyer agent, listing agent and agent TC on it with an email gets one email from testportal@clatitle.com: no login yet = the account invite (a fresh link on an invite already pending for that email); already has a login = the file link (MF-113 `resend_portal_access`, which also replaces the unsent MF-094 "added to order" email so they get one). Sent in parallel. The confirmation on the new file lists who was emailed and who was not, with why (for example no email on the contact). Place Order's wording no longer says no invites are sent. Code: `js/data/open-invites.js`.
- **Missing:** lenders, staff and people added later on Contacts are not auto-invited (Contacts has Resend portal invite). No SQL (uses MF-113's function). Test: `test/test-mf-137-invite-on-open.js`.
## One login, two user types: invite opens the file as that role, plus "View the portal as" (MF-114)
- **Status:** Built (PR open). Tracker row 622. Matt Landsberg, confirmed Dec 9 2026 5:39 PM ET (Gmail 1a25cf69c1565146; repeat of his Dec 2 item #2): "Following an invite for a specific file must log the user in as that user type for that file (same email as buyer on one file and agent on another -> buyer invite opens the buyer file), and add an option inside the portal to switch user types."
- **What's built:** a file link (the portal invite / Resend portal invite email, MF-113 / MF-137) opens that file after sign-in, and the file already acts on that person's role there. Opening the file now also switches the rest of the portal to that user type. A login that is an agent (or agent TC) on some files and a buyer or seller on others gets "View the portal as: Agent | Buyer / Seller" in the name menu (computer and phone). Agent shows the agent dashboard with only their agent files and those files' tasks; Buyer / Seller shows the client Open Orders cards with only their own purchases and sales. A file where they are both (an agent buying for themselves) shows in both. The choice is kept per browser (localStorage `cla-portal:acting-as:<profile id>`).
- **How it is limited:** screen only. Which files a person can open is still decided by the database (RLS unchanged). Staff and one-type logins see no switch. No SQL, no extra page calls (the lists filter rows already read).
- **Missing:** a brand-new person who accepts an account invite still lands on their home page (they hold one type, so it is the right one). Test: `test/test-mf-114-role-switch.js`.
## Admin > Activity Time: active time for Processors and Preprocessors (MF-135)
- **Status:** Built (PR open). Tracker row 623. Matt Landsberg, confirmed Dec 9 2026 5:39 PM ET (Gmail 1a25cf69c1565146): an admin activity timer for processor-type roles only; activity = clicks, typing, navigation or focus; a gap over 10 minutes counts as inactive; show day / week / month totals and who is active now.
- **What's built:** while a Processor or Preprocessor uses the portal, the browser records at most one "active minute" a minute (a click, typing, moving to another page, or coming back to the portal tab). Admin > Activity Time (Admins and Super admins; in the menu next to Gmail Status) lists every active Processor and Preprocessor with Active now (activity in the last 10 minutes), last activity, and active time today, this week (from Monday) and this month, Eastern time. Each active minute counts the time to the next one when the gap is 10 minutes or less, otherwise one minute.
- **Database:** `supabase/migrations/20261211100000_mf135_staff_activity_time.sql` adds `public.staff_activity_minutes` (one row per person per active minute; RLS on, no direct access), `public.record_staff_activity()` (records only the signed-in Processor / Preprocessor, never a Super admin "view as" target) and `public.staff_activity_report(p_tz)` (Admins only). Undo: `supabase/rollbacks/20261211100000_mf135_staff_activity_time.sql`.
- **Speed:** one small write a minute at most per processor, sent 1.5 seconds after the click (never during the page change it started). The report is one read: about 175 ms on a local copy with 25 processors and 45 days of non-stop activity.
- **Missing:** no cleanup of old minutes yet (about 500 rows a working day per processor). Tests: `test/test-mf-135-activity-time.js`, `test/test-mf-135-activity-time-sql.sh`.

## Gmail: an email with a CLA file number in the subject goes to that file's Email tab (MF-138)
- **Status:** Built (PR open). Tracker row 624. Matt Landsberg, confirmed Dec 9 2026 5:39 PM ET (Gmail 1a25cf69c1565146): "Emails arriving in a Processor's email with a CLA file number in the subject are also saved to that file's inbox so everyone on the file can see them."
- **What's built:** the Gmail check (every 3 minutes, or Check for replies) now also looks at new mail that arrives in a connected Processor's, Preprocessor's or Admin's Gmail outside the threads the portal already follows. It reads only the Subject. When the subject names a file number that exists (for example MD-26-97207, any upper or lower case), the email (with its allowed attachments, as for replies) is saved on that file's Email tab and the thread is followed from then on, so replies go there too. Sent, draft, spam and trash are skipped; sales, TC, agent and client mailboxes are unchanged (only replies to portal emails, as before).
- **Who sees it:** the file's Email tab is CLA staff only (unchanged). Agents and clients do not see staff email.
- **Database:** `supabase/migrations/20261211110000_mf138_gmail_subject_routing.sql` adds `public.gmail_svc_subject_routing(p_profile)` and `public.gmail_svc_files_by_number(p_profile, p_numbers)` (service role only). Undo: `supabase/rollbacks/20261211110000_mf138_gmail_subject_routing.sql`. Edge: `supabase/functions/_shared/gmail-handlers.mjs` (redeploy gmail-sync on TEST after merge).
- **Limits:** at most 150 subject reads per mailbox per check; more than that in 3 minutes are left in Gmail. A message Gmail cannot read at that moment is not retried by subject.
- **Missing:** nothing. Tests: `test/test-mf-138-subject-routing.js`, `test/test-mf-138-subject-routing-sql.sh`.

## File ribbon: Source shows only to CLA staff (MF-139)
- **Status:** Built (PR open). Tracker row 625. Matt Landsberg, "Portal Feedback Dec 11" (Gmail 1a2666605af4483d, Dec 11 2026 1:37 PM ET), Agent User item 1. John approved building Dec 12 2026 without a confirm-back ("just fix it Ill talk to him") and overrode one part: keep the Sales Person.
- **What's built:** the file ribbon at the top of every file tab (Order # / Processor / Sales Person / Source) no longer shows **Source** on agent, buyer or seller logins. CLA staff logins still see it. Sales Person and Processor stay for everyone.
- **Decision:** John, Dec 12 2026: do not remove the sales rep from what buyers, sellers and agents see.
- **Already staff-only (unchanged):** Source of business on File Overview, Parties, Edit file, Accounting Basic Info and Place Order.
- **Missing:** the deals row still carries the source value in the database; outside users never see it on a screen. Tests: `test/test-mf-139-hide-source.js`.

## Open-tasks notification is dark orange (MF-140)
- **Status:** Built (PR open). Tracker row 626. Matt Landsberg, "Portal Feedback Dec 11" (Gmail 1a2666605af4483d, Dec 11 2026 1:37 PM ET), Agent User item 2; John approved building Dec 12 2026 without a confirm-back.
- **What's built:** the "You have N open tasks" notification at the top of the screen is dark orange (#c2410c) with white bold text and a white underlined Complete link and Dismiss (5.2:1 contrast), on computer and phone. Other warning boxes are unchanged.
- **Missing:** nothing. Test: `test/test-mf-140-task-banner-color.js`.

## Agents do not see the buyer / seller phone and email (MF-141)
- **Status:** Built (PR open). Tracker row 627. Matt Landsberg, "Portal Feedback Dec 11" (Gmail 1a2666605af4483d, Dec 11 2026 1:37 PM ET), Agent User item 3: "for the parties in the Agent user, remove the buyer and seller contact info (both listing and buyer's agent side)." John approved building Dec 12 2026 without a confirm-back.
- **What's built:** on an agent login (buyer agent, listing agent, or their TC), File Overview > Parties and Contacts show the buyer's and seller's names only, with no phone, email, Call or Email, on both sides of the file. An agent who is also the buyer or seller still sees their own row. CLA staff, buyers and sellers are unchanged. In-portal Message still works where it did.
- **Decision:** screen only. Agents entered most of this information themselves (Confirm client contact information), so the task forms still show what the agent typed.
- **Missing:** the overview and contacts reads still return the numbers to an agent's browser; they are not drawn. Test: `test/test-mf-141-agent-client-info.js`.
