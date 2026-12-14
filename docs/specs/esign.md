# CLA e-sign (ESIGN-1)

Asked by John Coester, Dec 8-9 2026: "Create a esigning platform." Use: buyers and sellers sign the ALTA settlement statement. John found
paid e-sign services (BoldSign, Dropbox Sign, DocuSign) too expensive and chose to build signing into the portal.

## How it should work

### Staff (processor, pre-processor, transaction coordinator, admin)

- **From the ALTA tab** (Accounting > ALTA, Buyer / Borrower or Seller view): **Send for signature** saves the statement as it stands as a PDF in
  Documents (seen only by that side and CLA staff), then opens the send window with that side's buyers or sellers ticked.
  - A buyer's ALTA on a financed file needs the box "The lender's closing instructions allow the buyer to e-sign the ALTA". If the lender does
    not allow it, the buyer signs at closing.
  - The request remembers the ALTA figures it was sent with. If the ledger changes afterwards, the ALTA view says "The figures changed after it
    was sent" and the processor cancels it and sends a new one.
- **From Documents**: any PDF has **Send for signature**. Signers can be buyers, sellers and agents on the file who have a portal login and an
  email address and who can see the document. Wire instructions are never sent. Word files, pictures and other files must be saved as a PDF first.
- **Signatures** (bottom of Documents): each request, who signed and when, **Certificate** (the full signing record), **Save signed copy**
  (once everyone has signed) and **Cancel request** (open or declined requests).
- **Save signed copy** builds the signature certificate PDF and saves it next to the document, with the same "Who can see it". The document and
  its certificate together are the signed copy.

### Signer (buyer, seller, agent)

The Sign task opens the signing page:

1. Open and read the document. If something is wrong (for example the ALTA figures), do not sign: "tell CLA Title what is wrong". The
   processor is told and the request shows the reason.
2. Accept the Consent to Electronic Records and Signatures (once per file).
3. Type the full name exactly as shown, then either keep it as typed (three styles) or draw a signature with a mouse, finger or pen.
4. Press "Email me a code", then enter the 6-digit code from the email. The code works for 15 minutes and allows 5 tries; a new code can be
   asked for after a minute, up to 6 codes per document.
5. Tick "I adopt the signature above as my electronic signature" and press Sign.

Only the signer can sign. An agent cannot sign for a client, and "View as" cannot sign or ask for a code.

## The "please sign" email (ESIGN-2)

Asked by John Coester, verbally on a call, Dec 10 2026 about 1:05 PM ET: when staff press Send for signature, each signer must get an email
telling them there is something to sign, with a link straight to their Sign task. Before this, the send made only a Sign task and an
in-portal notice; the only email was the 6-digit code.

**What the signer gets**, one email per signer per request, queued in `public.outbox` (kind and template `esign_request`):

- **To:** the signer's own portal login email (the address the 6-digit code goes to). Only the people `esign_request` accepted: a buyer, seller,
  buyer agent or listing agent on the file with an active login, who can see the document. Nobody else.
- **From:** `CLA Title Portal <testportal@clatitle.com>` (John's rule 8: portal emails come from testportal@clatitle.com), sent through the
  Gmail connection that holds that mailbox, not the file processor's Gmail. See "Sender" below.
- **Subject:** `You have a document to sign for MD-26-97260` (the file number; the street address if the file has no number).
- **Body** (plain text, like every outbox email; Gmail turns the web address into a link):

  ```
  Hello Sam,

  Pat Processor at C.L.A. Title & Escrow has asked you to sign a document for this order:

  File number: MD-26-97260
  Property: 3425 Winmoor Drive, Ijamsville, MD 21754
  Document: ALTA Settlement Statement - Buyer.pdf

  Open your Sign task here (sign in with your portal login):
  https://testportal.clatitle.com/#/deals/<file id>/tasks/<Sign task id>

  You will read the document, agree to sign electronically, and confirm it is you with a 6-digit code that we email you when you press
  "Email me a code". Nothing is signed until you finish those steps.

  For your security this email does not include the document or any code, and the link only works for you after you sign in. Please do not
  forward it. If you were not expecting it, do not open the link: call C.L.A. Title & Escrow at a phone number you already know.

  C.L.A. Title & Escrow
  ```

- **Typed text is cleaned:** the document name, street, file number and names are flattened to one line with link prefixes (`https:`, `www.`, `//`, `mailto:` and similar) removed, so a document or street name typed by someone cannot add lines or a link to an email the portal sends.
- **Never in it:** the document, the staff member's message, the document fingerprint, wire details or any code. The link is the same deep link
  as the in-portal notice; the signer must sign in, and the file's access rules still apply when the page opens.

- **After sign-in (follow-up, John Coester, Dec 10 2026, 3:36 PM ET).** A signed-out signer who opens the link is sent to Sign in; the portal saves the link
  and returns to it after sign-in (`js/data/agent-open-tasks.js`, `readSavedFileReturn`). That check used to allow only a file or a file tab, so the Sign task
  link (`#/deals/<file>/tasks/<task>`) was dropped and the signer landed on their home page (Open Orders for a buyer). It now keeps one task page too. The
  email link is unchanged, so emails already sent work. A signer who is already signed in opens the Sign task directly.

**Once only.** The email is queued when the signer is added to the request (a trigger on `signature_signers`), so it is exactly one per signer
per request: one Sign task per signer, a unique index on `outbox (task_id, to_profile_id)` for these rows (per recipient, so the copies the TC-only rule makes for a TC-only agent's TCs are not rejected), and `esign_request` refuses a second open request for the
same person and document, so pressing Send again sends nothing new. There is no separate "resend" button. After a cancel or a decline, a new
request is a new Sign task with a new link and so one new email, on purpose.

**Cancel.** If the request is cancelled or declined, or that signer signs or declines, before the email has gone out (the sender runs every minute),
the waiting email is marked `skipped` with the reason, so a dead link is never sent. An email that already went out cannot be recalled; the link
then says the request was cancelled.

**Sender.** The outbox sender normally sends every file email from the processor's own Gmail, and fails the email when that Gmail is not connected.
The invite emails do not use the outbox at all (they go through Supabase Auth's own mail, which can only invite a new login). So this email follows
the one existing exception in the outbox, "added to order": the row names the profile whose Gmail sends it (`sender_profile_id`), and
`private.outbox_sender_of` and the edge function's `senderIdFor` honour it. For `esign_request` that profile is the one whose connected Gmail
is testportal@clatitle.com (`private.esign_portal_mailbox()`); the row also carries `from_email` testportal@clatitle.com and `from_name`
CLA Title Portal, and the sender uses that display name instead of the connection holder's name. On TEST that connection belongs to the test
profile TEST PROCESSOR01. If the mailbox is not connected the row falls back to the file processor's Gmail (`sender_fallback` true, with a plain
reason). The edge function `outbox-send` must be redeployed for the portal mailbox to be used; until then the same row is sent from the
processor's Gmail, as the code email is.

**Never stops the request.** If queueing the email fails, a warning is logged and the request and Sign task still exist.

**Other rules that still apply to this email:** the TC-only rule (an agent who works through a TC has portal email redirected to the TC), the
outbox's Test mode, and `send_blocked`. Queueing adds no database call from the browser and no extra page load: the work is in the same database
call that makes the request (a handful of lookups by key per signer).

Database file: `supabase/migrations/20261210160000_esign_request_email.sql`; rollback: `supabase/rollbacks/20261210160000_esign_request_email.sql`.
Tests: `test/test-esign-sql.sh` (recipient, subject, link, sender, each of the four signer roles, one per signer, cancel, decline, sign, failure,
rollback) and `test/test-esign-email.js` (sender rule in the edge function).

## Why a signature counts

The federal ESIGN Act and the state UETA give an electronic signature the same effect as ink when the record shows consent, intent, who signed,
and a record that cannot be changed. For each signature the portal keeps:

| | What is kept |
|---|---|
| Consent | The time the signer accepted the e-sign consent on the file |
| Intent | Typed or drawn signature (kept as a picture), "I adopt" ticked, Sign pressed |
| Who signed | Their own login, plus the code emailed to their address on file (only a hash of the code is stored) |
| Record | The PDF's SHA-256 fingerprint when it was sent; IP address and device; every step in `signature_events`, which cannot be changed or deleted |

Fannie Mae and Freddie Mac accept electronic signatures that meet ESIGN and UETA; they do not require a particular vendor. A lender's own
closing instructions decide whether it accepts an e-signed buyer ALTA, which is why the processor confirms it. Notarized documents (deeds, deeds
of trust) still need a notary. John was told to have the underwriter or counsel review the certificate before go-live. Counsel should
also know that the document fingerprint is worked out by the staff member's browser when the document is sent (the database checks its form,
not the file itself).

## Database (supabase/migrations/20261209190000_esign_cla.sql)

- `signature_requests` gains `doc_sha256`, `doc_kind` (document / alta_buyer / alta_seller), `alta_fingerprint`, `lender_confirmed`,
  `signed_document_id`, `cancelled_at`, `cancelled_by`; status may now be `declined`.
- New `signature_evidence` holds what proves each signature: the signer's email, method, signature picture, consent time, code hash / sent /
  expires / sends / attempts / verified, IP address, device, declined time and reason. Nobody can read it directly; only the `esign_*`
  functions use it. `signature_signers` gets no new columns, and signed-in users may read only its original columns (its row policy still
  decides which rows). Signed-out visitors lose their old grants on both signature tables.
- Wrong-code tries and code requests lock the signer's rows, so tries sent at the same moment cannot get past the 5-try limit.
- Once the code email is sent (or skipped / blocked), the 6 digits in the stored outbox copy are replaced with ******.
- On the certificate, a signer sees their own evidence in full and only the name, status and time of any co-signer. Staff see everything.
- Rule 27 review on PR 603 (Grok, Dec 9 2026) found the first version stored the code hash in `signature_signers`, which signed-in users can
  read on TEST; a 6-digit code's hash can be reversed in about a second. That is what the points above fix. The file was also renamed from
  `20261209120000` (PR 599 used that number) to `20261209190000`.
- New `signature_events` (no direct access; rows can never be changed or deleted).
- Functions: `esign_candidates`, `esign_request`, `esign_list`, `esign_view`, `esign_send_code`, `esign_sign`, `esign_decline`,
  `esign_certificate`, `esign_attach_signed`; `cancel_signature_request` now also cancels a declined request.
- The demo `request_signature` and `sign_document` are dropped. The rollback restores them exactly and removes the new columns and table.
- The code email goes into `public.outbox` (kind `esign_code`) and is sent by the outbox sender from the file's processor's Gmail.

## Signing page (ESIGN-ROOM, part 1 of 3)

John Coester, Dec 10 2026, 4:33–4:54 PM ET: "the signing should act just like docusign or any other signing system"; "the link will take them where to sign"; "build that".

- **Link.** Each signer on a request gets their own link `https://testportal.clatitle.com/#/sign/<43 random characters>` in the please-sign email. Only a SHA-256 fingerprint is stored (`signature_evidence.access_hash`). It lasts 30 days and stops working once the request is signed, declined or cancelled, or that signer has signed. No sign-in and no code on this path. The link sits in the queued outbox row only until the email is sent, then the row's copy is blanked; a copy that goes to someone other than the signer (for example a TC under the TC-only rule) gets the Sign task link instead.
- **From the portal.** A signer who opens their Sign task goes to the same page through a separate 2-hour portal link (`esign_room_token`, signed-in users only, own task only), so the emailed link keeps working.
- **Signed-out access.** The page calls the `esign-room` edge function (actions open, pdf, finish, decline). It holds the service-role key and calls only `service_esign_room_*` (service role only). The document is a 60-second signed download link for that one file. Tries are limited to 60 per 15 minutes per address and per link (`private.esign_room_attempts`). Messages shown to the signer are plain; technical errors are never passed on.
- **Page.** The document drawn on screen (PDF.js 4.10.38, vendored under `js/data/vendor/pdfjs`, loaded only on this page). Yellow tags: Sign here, Initial here, Date. Start goes to the first tag, Next to the next empty one. Adopt Your Signature once: name and initials filled in, three handwriting styles (bundled OFL fonts) or draw. Tapping a tag stamps it; the date fills in when the signature is stamped. Finish turns on when every required tag is done and the consent box is ticked. Decline is under Other actions. On phones the Finish button sits in a bar at the bottom.
- **Record.** Finish saves the typed name, initials, signature and initials pictures, style, tag values, time, IP address, browser and how the page was opened (`signed_via`: email link or portal sign-in) on `signature_evidence`, and logs `link_opened` / `signed` / `declined` events. The signer's Sign task is marked done; when every signer has signed the request is marked signed.
- **Boxes.** `signature_fields` holds placed boxes (part 2 adds the drag-and-drop). With none placed, each signer gets a signature box and a date box at the end of the last page.
- **Not yet (part 3).** Stamping signatures into the PDF; the certificate page; telling the processor; emailing signers the finished copy. The Finish screen says CLA will send the completed document.

## Placing the fields (ESIGN-ROOM, part 2 of 3)

John Coester, Dec 10 2026: "the signing should act just like docusign".

- **Where.** Documents (and the Accounting ALTA tab) > Send for signature > pick signers > **Next: place fields**. The send window hides while the place-fields screen is open; Back returns to it with the boxes kept.
- **Screen.** Left (top on a phone): the signers, each with a color and a count of their boxes; the four fields; the selected box's settings (Required, Label for a Text box, Remove). Right: the PDF's pages. Drag a field onto a page, or tap a field then tap the page. Drag a box to move it, drag its corner to resize it, press its x (or Delete) to remove it.
- **Rules.** At most 60 boxes. Every signer needs at least one Sign here box. Sign here and Date signed are always required; Initial here and Text can be optional. A Text label is at most 60 characters; the words typed into a Text box at most 100. Places are fractions of the page; a box past the document's last page moves to the last page on the signing page.
- **Database.** `public.esign_request_fields(...esign_request arguments..., p_fields jsonb)` checks every box (signer is on the request, kind, page 1..2000, box on the page), then calls the same request function (Sign tasks, emails) and saves the boxes in the same transaction. `signature_fields` gains kind `text` and `label`; it stays closed to every role. Finish asks for initials only when an initials box is required or used.

## Go to my portal after signing (ESIGN-BACK)

John Coester, test video Dec 10 2026 7:04 PM ET: after signing, a way back to the portal.

- The "You're done signing" screen (and the already signed, declined, cancelled and expired screens) has a **Go to my portal** button that opens the signer's order, `#/deals/<order id>`. When they came from their Sign task, it goes back there instead.
- Signed out, the portal shows Sign in and then returns to that order (the saved-link rule from ESIGN-2 follow-up, PR 612).
- `esign_room_open` (database file `20261211010000_esign_back.sql`) adds `dealId` for any link that belongs to a request. A made-up or broken link gets no order id. The order id opens nothing on its own: the order page needs the signer's own sign-in and the normal file rules. Rollback: `supabase/rollbacks/20261211010000_esign_back.sql`. No edge function change (it passes the answer through).

## Your documents on this order (ESIGN-LIST)

John Coester, test video Dec 10 2026 7:04 PM ET: a side panel on the signing page listing the signer's other documents on the file, with a click to open the next one.

- **Panel.** When a signer has two or more signature requests on the same order, the signing page shows "Your documents on this order" (left side on a computer; a fold-out list on a phone, folded at first) with each document's status: Open now, Needs signing, Signed, Declined. Another document that still needs signing is a button.
- **Only theirs.** `esign_room_open` adds `myRequests`: the link holder's own requests on that one order, documents they may see (`doc_visible_to`), oldest first, at most 50. Never other signers' documents, never another order. Cancelled requests are left out unless it is the one open. A used link (signed, declined, cancelled) still lists them while the link is within its time; an expired or made-up link gets none.
- **Open the next one.** The button calls the esign-room edge function (action `hop`, rate-limited like every action) → `service_esign_room_hop` (service role only) → `private.esign_room_hop`. It checks that the link works, that the chosen request is on the same order with the same signer, and that it is still open. It then returns a fresh 2-hour link for that one request (SHA-256 only, in `signature_evidence.hop_hash`; `hop_via` keeps how the signer first came in). The emailed link for that request keeps working. Leaving a half-filled document asks first.
- **After Finish.** "You're done signing" offers **Sign the next document: <name>** when one is left, then Go to my portal, then the list with this one marked Signed. The already-signed, declined and cancelled screens do the same.
- Database file `20261211020000_esign_list.sql` (rollback `supabase/rollbacks/20261211020000_esign_list.sql`). The esign-room edge function needs a redeploy (new `hop` action).

## Completed PDF, certificate and emails (ESIGN-DONE, part 3 of 3)

John Coester, Dec 10 2026: "it must work just like DocuSign". When every signer on a request has finished:

- **The completed PDF.** The esign-room edge function draws each signer's signature and initials pictures, the dates and the Text box words into the boxes they filled (page 0 = last page; positions are the same fractions the signing page uses), prints "CLA Title e-sign request ID: <id>" small at the top of every page, and appends a **Certificate of Completion**: the request id, document, file number, property, sender, sent and completed times, the original's SHA-256, and for each signer their name, email, role, sent / first viewed / signed times (Eastern, labelled ET), IP address ("not captured" when there is none), how they opened it (email link or portal sign-in), the name they signed as, their signature picture, and the e-sign consent they accepted (title, version, time), then the consent text. Code: `js/data/esign-done-pdf.js` (pdf-lib 1.17.1 passed in; `supabase/functions/esign-room/esign-done-pdf.js` is an exact copy, checked by a test).
- **Saved on the order.** Uploaded to `deal-documents/<order>/<new document id>/completed.pdf` (never overwrites), then `service_esign_done_save` (service role only, row lock, once per request) adds the document "<name> - Completed.pdf" with type **Completed** and the original's visibility, and sets `signature_requests.signed_document_id` (the column ESIGN-1's Save signed copy used). Staff Documents lists it with type Completed; the staff Signatures list shows the request as Completed with "Completed copy: <name>". A second finish at the same moment keeps the first copy and removes its own upload. If making it fails, the signature still counts; the next open of a signed link makes it.
- **The done screen.** The last signer's "You're done signing" shows the completed PDF on the page (every page, fitted to the width) with **Download the completed PDF** (the file is fetched once, so the button keeps working after the 60-second link runs out).
- **The left list.** A completed request shows **Completed · view**; a click opens the completed PDF (server-checked: the link holder's own signed request on the same order). An already-signed link shows **View the completed document**.
- **The emails.** Every signer and the staff sender get "Completed: <document> for <file#>" from testportal@clatitle.com through the outbox (template `esign_completed`; `outbox_sender_of` and the outbox-send function honour the portal mailbox like `esign_request`). Each has their own link `https://testportal.clatitle.com/#/signed/<token>` that opens the completed PDF straight away: no sign-in, no code. 30 days. Only the SHA-256 is kept (`private.esign_done_links`). A copy addressed to anyone else (the TC-only rule) gets the portal Documents link instead; the link is removed from the stored copy once sent. The email never carries the document or wire details.
- **#/signed/<token>** (`js/pages/esign-signed.js`, public route): the edge function action `done` (rate-limited like every action) checks the link and returns a 60-second download link; opening is recorded ("opened the completed document", once per 10 minutes). Action `donepdf` does the same from a signing link for the list and the already-signed screen.
- Database file `20261211040000_esign_done.sql` (rollback included). Redeploy esign-room (files `index.ts`, `logic.mjs`, `esign-done-pdf.js`) and outbox-send (sender list).

## Order Contacts, outside recipients and signing order (FF-123)

Asked by Francis Santos (emails Dec 14 2026, 3:08 PM ET; confirmed 3:42 PM ET; tracker row 637).

- Placing a Signature, Initials, Date or Text box opens the picker: four tabs (switching changes the box type), "Add Signature Line for", "On this document" (people already picked), "Order Contacts" with a role tag on each name, "Search contacts..." (name or role), "+ Add Recipient", Add and Cancel (Cancel removes the box just placed).
- The Order Contacts come from `esign_recipients(document)` (processors only): the order's logins (Buyer / Seller, Borrower on a refinance, Buyer Agent, Listing Agent, Lender), the order's contacts with their participant role, and each contact's spouse (from spouse details, tag "<role> Spouse"). People with no email, and logins who cannot see the document, are shown greyed with the reason. For an ALTA only that side's people are offered and no typed-in recipients.
- "+ Add Recipient": name (at least 2 letters) and email. "Save to Order Contacts" creates the contact and adds it to the order as Other; otherwise the person is kept only on this request (table `signature_guests`, readable only by the database functions).
- Up to 20 recipients; the same email twice is refused; once boxes are placed every recipient needs a Sign here box (with no boxes, each gets the default Sign here and Date boxes as before).
- Every recipient gets an emailed link (`#/sign/<token>`). Logins also get their Sign task; outside people get no task and their email says no portal account is needed. An outside person's link opens only their own request and boxes; their consent and evidence are recorded the same way and they appear on the certificate.
- Signing order: off by default (everyone emailed at once). With "Set signing order" each signer has a number; only number 1 is emailed, the next is emailed when the one before signs. Someone opening early sees "It is not your turn to sign yet" with who they are waiting for, and the database refuses to sign out of turn.
- Kept: send is processor (manager) only, View as cannot send, wire instructions are never sent, document visibility for logins, links stripped from outbox copies, and the completed copy with certificate saved to Documents.
- Database: `supabase/migrations/20261214180000_ff123_esign_recipients.sql`; rollback restores the earlier functions (the guest table and new columns stay, unused).

## Browser

- `js/data/esign.js`: rules and helpers (fingerprint, typed-signature picture, masks).
- `js/data/pdf-mini.js`: a small PDF writer (no outside library). `js/data/esign-pdf.js`: the ALTA PDF and the certificate PDF.
- `js/data/mock-part-esign.js` (demo data; the code is also shown on screen there) and `js/data/supabase-esign.js` (live site).
- `js/pages/esign-ui.js` (staff send window, Signatures table, certificate) and `js/pages/esign-sign.js` (the signer's page).

## Not in this version

- ID check (driver's license + selfie through Stripe Identity, $1.50 each). Needs a Stripe account from John. Planned as ESIGN-3 (ESIGN-2 is the "please sign" email below).
- Rotated pages: boxes are drawn on the page as stored (the fake documents are upright).
- Text-message codes (CLA's RingCentral numbers could send them later).
- A styled button in the "please sign" email. The outbox sends plain text; the link is the web address on its own line.
- The code still sits in the sent email itself (in the processor's Gmail Sent folder and the file's email log). It expires after 15 minutes
  and only the signer's own login can use it.
