# Portal tab-switch speed (PORTAL-TAB-SPEED-1)

Owner: Leader. Requested by John Coester (every tab switch and action under 1 s). TEST only. No database file, RLS unchanged.

## How it should work

- Moving between the tabs of one file (Overview, Tasks, Documents, …) reuses what the portal already read for that file and person for up to 30 s, unless something was saved in between. Only reads that belong to the new tab are sent.
- A check that normally changes nothing (the fee fill-in when a file opens, the email badge count, the Gmail banner check, the notification subscription, the voice check) no longer counts as a save, so it no longer throws away those reads and the sidebar file list.
- The fee fill-in check is skipped on later tabs of the same file for 30 s when it found nothing to fill in (same person, same file, nothing saved since).
- Reads that do not depend on each other run together: the file's email badge (list, read cursor, read marks), the folder list and its counts, the agreements (who I am and the list, then my acknowledgements and the staff status), the four staff lists of the Edit order form, the Gmail list in the file overview, and the people on a file for the Documents "Who can see it" choices.
- The Documents folder counts use the same documents read as the list (same table, file and RLS), so there is one documents read instead of two.
- A client or TC tab draws its header (counts) while the tab draws, not after it. Messages and Email still count after the tab draws, because opening a conversation there marks it read.
- The agreements are one read per person and file, shared by the To-do list and the tab header. "Your agent" is one read per navigation and starts with the bell count.
- The bell count no longer holds the page. After a person's first page, the page draws with that person's last count and the new count is painted when it arrives. The first page after sign-in, or for another person, still waits.
- Once a file page is up, the code for Tasks, Documents, Messages and Contacts loads while the browser is idle. Code only: nothing is read and no one is checked; each tab still checks everything when opened.

## Safety

- Every carried read is keyed by the signed-in person and dropped on any save, sign-out or person change (existing carry rules). The server (RLS) still decides what every read returns.
- A fee fill-in counts as a save when it applied fees or failed for any reason other than the accounting access refusal (off, staff only, read-only), which comes before any fee is written.

## Tests

- `test/test-tab-switch-speed.js` (new): badge and banner checks are reads; a refused fee fill-in keeps the carried reads, another failure does not; agreements shared per page and across tabs, read again after acknowledging and for another person; folder counts from the one documents read and still right; the code warm-up is code only and skipped in tests; source checks for the Messages/Email exception, the fee-check key and the bell rules.
- Stamp-pin tests moved to 202612031800 for the changed modules only (rule 5 note in the PR).

## Not done (follow-ups)

- CRM Leads and Deals read their lists one after another (crm.js, crm-deals.js; CRM Bot area).
- The notification count and the documents policy are slow in the database (RLS): needs SQL, reported, not changed.
- A note save is four writes and reads one after another, then a fresh redraw; unchanged.
