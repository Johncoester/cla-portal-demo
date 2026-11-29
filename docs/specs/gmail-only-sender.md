# Portal email: staff Gmail only, no fallback sender

John Coester, chat 9:32 AM ET Nov 29 2026 (t2137u): "NO fallback to portal@clatitle.com. All emails send from the staff member's own Gmail." This replaces the earlier fallback request (Connect checklist item 1; tracker rows 463, 464, 488).

The five parts, one tracker row and one pull request each:

| Part | What | Status |
|---|---|---|
| A | Bell alert (one per failure burst) and banner when emails fail because the sender's Gmail isn't connected; cleared on connect | PR 480 |
| B | On connect, retry that person's failed emails from the last 7 days, once each (TEST: test/team addresses only) | PR open |
| C | Admin screen: every staff member, Gmail Connected / Not connected | Not started |
| D | "Not sent" with the reason on the file wherever the email would appear (Email tab, Messages, task Remind) | Not started |
| E | "You've been added to order X" email when an existing agent is added to another order (Connect checklist #2, row 1.4) | Not started |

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
- TEST guard (private.outbox_send_settings.retry_safe_only, on by default): a retried email is sent only when every address (to, cc, bcc) is a clatestportal+ test address or an @clatitle.com team address. Otherwise it is held with the reason "Test portal: this email was not sent again after Gmail was connected because X is not a test or team address." and the sender marks it blocked. Production turns the guard off in the settings when it goes live.
- Safe: a problem in the retry only raises a warning; it never undoes the Gmail connect and never stops an email being marked failed.
