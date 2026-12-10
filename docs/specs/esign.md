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
2. On the same screen: tick the Consent to Electronic Records and Signatures (once per file; the first signing records it before anything else).
3. The full name comes filled in from the signer's profile (they can fix spelling, but it must match the profile name). Keep the typed
   signature (three styles) or draw one with a mouse, finger or pen.
4. A signer whose portal sign-in began in the last 30 minutes enters no code. A signer with an older sign-in presses "Email me a code" and
   enters the 6-digit code from the email (15 minutes, 5 tries, a new code after a minute, 6 codes per document). The database decides which;
   if the sign-in turns out to be too old when Sign is pressed, the code box appears and nothing is lost.
5. Press "Adopt and sign". The adoption wording ("I have read this document. I adopt the signature above as my electronic signature...") is printed
   right above the button.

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

## Simpler signing (ESIGN-SIMPLE)

Asked by John Coester in chat, Dec 10 2026, 3:50-3:53 PM ET: the emailed code and typing the name felt redundant for someone already signed in
("do it" after the design below).

- **Name:** comes filled in from the profile name, one tap to adopt. Edit or draw instead. The signature itself stays (it is the act of signing).
- **Code:** skipped when the signer signed in to the portal in the last 30 minutes. `private.esign_fresh_login(profile)` reads the `session_id` claim of the
  JWT PostgREST already verified for the request, finds that row in `auth.sessions` and uses its `created_at` (when that sign-in began). It counts only if
  the session is the signer's own (`auth.uid()`), has not ended (`not_after`) and still exists (signing out deletes it). Anything else (no claim,
  not a uuid, unknown id, another person's session) gives no fresh login, so the code is required. The browser sends no time and no "skip" flag.
- **Record:** `signature_evidence.identity_method` (`portal_login` or `email_code`) and `login_at`. The signing record gets `login_verified`
  ("Identity confirmed: signed in to the portal at ... ET, N minutes before signing") or `code_verified`; the certificate (screen and PDF) shows it.
- **Consent:** now a tick on the signing screen. The consent record (`agreement_acks`) is written first, exactly as when it was its own step.
- **Email:** the ESIGN-2 "please sign" email's one sentence about the code now says the code is asked for only after an older sign-in.
- **Gives up:** someone at a signer's unlocked computer within 30 minutes of the sign-in could sign without the email code. The signer's own Sign task,
  the consent, the sign-in time, IP and device are on the record. After 30 minutes the code comes back.

Database file: `supabase/migrations/20261210170000_esign_fresh_login.sql`; rollback: `supabase/rollbacks/20261210170000_esign_fresh_login.sql`
(puts the three functions and the email sentence back; the two new columns stay so no record is lost). Tests: `test/test-esign-sql.sh`
(fresh, old, missing, ended, someone else's and made-up sessions; each of the four signer roles; View as; rollback and re-apply) and `test/test-esign.js`.

## Why a signature counts

The federal ESIGN Act and the state UETA give an electronic signature the same effect as ink when the record shows consent, intent, who signed,
and a record that cannot be changed. For each signature the portal keeps:

| | What is kept |
|---|---|
| Consent | The time the signer accepted the e-sign consent on the file |
| Intent | Typed or drawn signature (kept as a picture), "I adopt" ticked, Sign pressed |
| Who signed | Their own login, plus either a portal sign-in from the last 30 minutes (the sign-in time is kept) or the code emailed to their address on file (only a hash of the code is stored). Which one is kept in `identity_method` |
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
- **Not yet (parts 2 and 3).** Staff placing boxes; stamping signatures into the PDF; the certificate page; telling the processor; emailing signers the finished copy. The Finish screen says CLA will send the completed document.

## Browser

- `js/data/esign.js`: rules and helpers (fingerprint, typed-signature picture, masks).
- `js/data/pdf-mini.js`: a small PDF writer (no outside library). `js/data/esign-pdf.js`: the ALTA PDF and the certificate PDF.
- `js/data/mock-part-esign.js` (demo data; the code is also shown on screen there) and `js/data/supabase-esign.js` (live site).
- `js/pages/esign-ui.js` (staff send window, Signatures table, certificate) and `js/pages/esign-sign.js` (the signer's page).

## Not in this version

- ID check (driver's license + selfie through Stripe Identity, $1.50 each). Needs a Stripe account from John. Planned as ESIGN-3 (ESIGN-2 is the "please sign" email below).
- Signatures stamped onto the document's own pages. The signed copy is the unchanged PDF plus the certificate PDF.
- Text-message codes (CLA's RingCentral numbers could send them later).
- Signing order (one signer after another). Everyone on a request can sign in any order.
- A styled button in the "please sign" email. The outbox sends plain text; the link is the web address on its own line.
- The code still sits in the sent email itself (in the processor's Gmail Sent folder and the file's email log). It expires after 15 minutes
  and only the signer's own login can use it.
