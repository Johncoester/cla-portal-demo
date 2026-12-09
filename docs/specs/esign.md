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

## Browser

- `js/data/esign.js`: rules and helpers (fingerprint, typed-signature picture, masks).
- `js/data/pdf-mini.js`: a small PDF writer (no outside library). `js/data/esign-pdf.js`: the ALTA PDF and the certificate PDF.
- `js/data/mock-part-esign.js` (demo data; the code is also shown on screen there) and `js/data/supabase-esign.js` (live site).
- `js/pages/esign-ui.js` (staff send window, Signatures table, certificate) and `js/pages/esign-sign.js` (the signer's page).

## Not in this version

- ID check (driver's license + selfie through Stripe Identity, $1.50 each). Needs a Stripe account from John. Planned as ESIGN-2.
- Signatures stamped onto the document's own pages. The signed copy is the unchanged PDF plus the certificate PDF.
- Text-message codes (CLA's RingCentral numbers could send them later).
- Signing order (one signer after another). Everyone on a request can sign in any order.
- The code still sits in the sent email itself (in the processor's Gmail Sent folder and the file's email log). It expires after 15 minutes
  and only the signer's own login can use it.
