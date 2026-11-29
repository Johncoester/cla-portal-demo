# Portal email: staff Gmail only, no fallback sender

John Coester, chat 9:32 AM ET Nov 29 2026 (t2137u): "NO fallback to portal@clatitle.com. All emails send from the staff member's own Gmail." This replaces the earlier fallback request (Connect checklist item 1; tracker rows 463, 464, 488).

The five parts, one tracker row and one pull request each:

| Part | What | Status |
|---|---|---|
| A | Bell alert (one per failure burst) and banner when emails fail because the sender's Gmail isn't connected; cleared on connect | PR 480 |
| B | On connect, retry that person's failed emails from the last 7 days, once each (TEST: clatestportal+ test inboxes only) | PR 481 |
| C | Admin screen: every staff member, Gmail Connected / Not connected | PR open |
| D | "Not sent" with the reason on the file wherever the email would appear (Email tab, Messages, task Remind) | Not started |
| E | "You've been added to order X" email when an existing agent is added to another order (Connect checklist #2, row 1.4) | Live on TEST (PR 484, Nov 29 2026) |

## A. Alert and banner

- Who: the file's processor (outbox-send sends every file email from the processor's Gmail).
- When: outbox-send marks an email failed with "Gmail is not connected to the portal" or "Gmail needs to be connected again".
- One bell alert per burst: no new alert while an earlier one is unread or was made in the last 12 hours.
- Banner on every page for that staff member while their Gmail is not connected and emails on their files failed for that reason in the last 7 days. Read once and cached 2 minutes (Profile Setting asks fresh), so no extra call per page.
- Connecting Gmail marks the alert read and the banner goes away.

## B. Retry after connecting

- When: the processor's Gmail row becomes connected (first connect or reconnect).
- What: their files' outbox emails with status failed, created in the last 7 days, whose reason is "Gmail is not connected" or "needs to be connected again", go back to queued. The every-minute sender then sends them from the newly connected Gmail.
- Send once: each email gets outbox.gmail_retry_at when it is queued again. An email with that mark, a sent time or a Google message id is never queued again, so a second connect never sends it twice.
- A send run that started just before the connect can fail an email with "not connected" right after it; that email is queued once too (Gmail connected in the last 15 minutes).
- TEST guard (private.outbox_send_settings.retry_safe_only, on by default): John said "test addresses only on the test portal". A retried email is sent only when every address (to, cc, bcc) is a test inbox: it matches the existing Test mode pattern (test_address_regex, clatestportal+) AND the built-in clatestportal+ pattern, the same double check outbox-send uses. Everything else is held, including real staff @clatitle.com mailboxes, with the reason "Test portal: this email was not sent again after Gmail was connected because X is not a test inbox (clatestportal+). On the test portal only test inboxes get resent emails." and the sender marks it blocked. Emails that are not retries keep the current live-mode behavior. Production turns the guard off (`update private.outbox_send_settings set retry_safe_only = false;`) when it goes live.
- Safe: a problem in the retry only raises a warning; it never undoes the Gmail connect and never stops an email being marked failed.

### B follow-ups (CRM Bot rule 27 review of PR 481, non-blocking)

- N1: a NULL cc/bcc element passed `private.outbox_retry_unsafe`. Fixed in GMAIL-ONLY-C (20261131450000): each address is checked as `lower(btrim(coalesce(a, '')))`, so a blank element holds the retry.
- N2: turning `retry_safe_only` off on production is a live-sending change and is John's decision.
- N3: the B rollback drops `outbox.gmail_retry_at`, so a rollback followed by a re-apply can resend an email once more.
- N4: marking an email failed by hand within 15 minutes of a connect re-runs the retry (still once per row).

## C. Admin > Gmail Status

- Who sees it: Admins and Super admins (menu item Gmail Status, `#/admin/gmail`). The database refuses everyone else (`public.admin_gmail_status`).
- Who is listed: every active staff member in a Gmail role (Processor, Preprocessor, Sales Person, Sales Team, Transaction Coordinator, Admin, Super admin). Not connected first, then by name.
- Columns: staff member (name and login email), role, Gmail (Connected with the connected address, Not connected, or Not connected (needs reconnecting)), connected since, and emails not sent in the last 7 days because their Gmail was not connected (files they process).
- A summary line: "X of Y staff connected · Z not connected". No tokens or Google error text are shown.

## D. "Not sent" on the file

- Where: the file's Email tab and Messages tab show a "Not sent" box at the top listing each automatic email on that file that did not go (status failed or skipped shows "Not sent"; held by the portal shows "Not sent (held)"), with the subject, recipient, time and the plain reason (for example "Not sent: Pat Lee's Gmail is not connected to the portal (Profile Setting > Gmail > Connect)."). Five are shown; the rest link to the Reminder Outbox, which already shows the same status and reason.
- Who sees it: Admins, Super admins, Processors, Preprocessors and TCs: the same people the database already lets read the outbox (`outbox_select`). Clients, agents and sales staff see nothing and the portal makes no call for them.
- Speed: one capped read of that file's outbox (100 newest rows, `outbox(deal_id, created_at)` order), started in the same batch as the tab's other reads, so it adds no wait.
- No database change: no SQL, RLS, SECURITY DEFINER or guard change.
- Task Remind and task history: `taskNotSentLine(rows, taskId)` in `js/pages/outbox-not-sent.js` gives the one-line "Not sent" with the reason for a task's latest email. CONNECT-REMIND (PR 454, held for John) owns the Remind button and the task screens, so it picks this up once approved: read `api.listDealOutbox(deal.id)` once per tasks page (with `loadFileOutbox`) and put `taskNotSentLine` next to Remind and on the task's history.

## E. "You've been added to order X"

- When: someone who already has a portal login (an agent, agent TC, buyer, seller, lender or other outside party, or a TC) is added to an order. Any way they are added counts (the order form, Contacts, an agent's TC being placed) because a trigger on the file's people does it.
- Not sent: to someone new who has no login yet or has a pending portal invite (the invite covers them), to staff placed on a file, to TC-only contacts, to an inactive login, or to the person who added themselves. Never twice for the same person and file, even after they are removed and added again (unique index).
- The email: subject "You've been added to order {file number}"; the body names the order and their role, links to `https://testportal.clatitle.com/#/deals/{id}`, and is signed by the staff member who added them. Resend invite (PR 474, MF-085) is unchanged.
- Sender: the signed-in staff member who added them (an active Gmail-role user), recorded on the outbox row (`sender_profile_id`, `template_key` 'added_to_order'). Someone else adding (an agent placing their TC, a system job): the file's processor, the existing rule. One rule in both places: `private.outbox_sender_of` (database) and `senderIdFor` (outbox-send).
- Same pipeline: it is an outbox row, so the TC-only rule, the send mode and TEST address rules, A's alert and banner, B's retry (to the sender when they connect), C's counts and D's "Not sent" all apply. A, B and C now follow the row's sender; every other email still goes from the file's processor.
- System and bulk adds send nothing: a person placed by another trigger (`pg_trigger_depth() > 1`, for example `agent_tc_place_on_link` -> `place_agent_tcs` putting a newly linked TC on every file the agent is on), an add with no signed-in user, or a job that sets `cla.bulk_add = 'on'`. Any future import that adds people in bulk must set `cla.bulk_add`. Closed and Cancelled files get no email.
- TEST guard at queue time: TEST sends in live mode, so while `private.outbox_send_settings.retry_safe_only` is on (the default), a recipient that is not a test inbox (the stored `test_address_regex` AND the built-in clatestportal+ pattern, the same rule as B) is held with the reason "Test portal: this "added to order" email was not sent because X is not a test inbox (clatestportal+). On the test portal only test inboxes get these emails." It shows as Not sent (held) on the file (D). Turning `retry_safe_only` off in production is a live-sending decision for John.
- The add never fails because of the email (exception-safe trigger).
- Database: `20261131460000_mf094_added_to_order_email.sql` (rule 27). Undo: `supabase/rollbacks/20261131460000_mf094_added_to_order_email.sql` restores A, B and C exactly. After merge, deploy `outbox-send` on TEST at the same time as the migration.
- Pre-production follow-up (GMAIL-ONLY-E-TC, tracker row 518; CRM Bot re-review of PR 484): `pg_trigger_depth() > 1` also silences `place_agent_tcs_row`. When staff add an agent, the agent's linked TC is placed on the file without an email, and for a TC-only agent nobody is told. Suggested fix: have `place_agent_tcs_link` set `cla.bulk_add` locally (so the link cascade stays silent) instead of relying on the depth check, so a TC placed with a staff-added agent is emailed. Not built yet; it needs its own PR and a rule 27 review.
- Production follow-up: the link is hard-coded to the TEST portal address, like the edge functions' `PORTAL_ORIGIN`. Production needs a setting for the portal link (for example a `portal_url` column in `private.outbox_send_settings`) before this goes live there.
- Rollback together: rolling back this migration keeps the 'added_to_order' rows already queued, so roll back the `outbox-send` edge function to the previous commit at the same time. Otherwise the new outbox-send keeps sending them from the adder, or the old one sends them from the processor.

