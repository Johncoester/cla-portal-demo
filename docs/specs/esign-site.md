# CLA e-sign site (ESIGN-SITE-1)

Asked by John Coester, Dec 15 2026 (chat with Claude):
- "Can we build a separate portal called clattileesign or something that's connected with this. It will be used for signing outside of the portal."
- Answers on the same day: web address esign.clatitle.com; CLA staff send; drag the boxes onto the page; any PDF and CLA templates.
- Then: "Users will be set up through their email addresses. Documents will be sent through their emails. I will invite users into the
  portal. Example would be HR ... Documents will be saved at their user level. Admins should be able to see all documents."

## How it should work

### Who uses it

- **E-sign administrators** are their own list, not the portal's admins. John, Dec 15 2026: "Only me, plus anyone I add". The site holds HR files, hiring papers and NDAs.
  - It starts with John alone.
  - On the Users page an administrator can **Make admin** or **Remove admin** for anyone on the list. Nobody can take away their own.
  - Administrators see **Everyone's documents** and the **Users** page.
  - A portal login alone, even Super admin, does not open the site.
- **Invited users**: an Admin types an email (and a first name for someone new) under Users > Invite someone.
  - Someone with a CLA portal login is added at once. They get an email saying where to sign in, and use their portal password.
  - Anyone else gets a one-time link (14 days) to choose a password. Their login is an outside login with no portal files.
  - An Admin can **Remove** a user (their documents are kept) or **Cancel invite**.
- **Signers** need no account. Each one gets their own emailed link and signs on the same signing page as the portal's e-sign: consent,
  adopt a signature, the boxes, Finish, Decline.

### Sending a document

1. My documents > **Send a document**, then pick a PDF (up to 50 MB).
2. An optional message to the signers, then **Next: place fields**.
3. Drag Sign here, Initial here, Date signed and Text boxes onto the pages, or tap a box and then tap the page.
   - Each box asks who it is for. Add a person by name and email; after that they can be picked for more boxes.
   - Optional: **Set signing order** (one after another).
4. **Send**. Each signer gets "Please sign: <document>" from testportal@clatitle.com, with their own link.
5. When everyone has signed, the completed PDF (with the Certificate of Completion at the end) is saved under the sender. The signers and
   the sender get the "Completed" email.

### What each document shows

- Each request: who has signed and when, who is still waiting, or who declined and why.
- **Download** (the original), **Download signed copy** (once completed), **Certificate** (the signing record) and **Cancel request**
  (open or declined requests).
- **Send for signature** again on a document that was already uploaded.

### Who can see what

- A user sees only their own documents. E-sign administrators see everyone's.
- The portal's "View as" never reaches the site or its documents: a Super admin viewing as someone does not see that person's documents.
- Portal staff do **not** see site documents through the portal, even though the portal lets staff read every order's documents.
  This is enforced in the database by restrictive row rules on `public.documents` and on the files.
- The portal's own Certificate, View, Cancel and Attach functions refuse a request that has no order.
- Every portal lookup of a document by its id goes through `private.document_readable`. It answers a site document only to its owner and e-sign administrators; the portal's own rule is kept as `document_readable_portal`.
- The request, its signers and its activity lines are hidden from portal staff by restrictive rules on `signature_requests`, `signature_signers` and `activity_log`.
- A site request is never tied to an order: `deal_id` stays empty, and the portal's lists only show requests on an order.

## Where things are

- **Page:** `esign.html` (testportal.clatitle.com/esign.html). esign.clatitle.com forwards there (a Cloudflare redirect rule, set up by John).
- **Browser:**
  - `js/esign-site/main.js`: the screens.
  - `js/esign-site/site-api.js`: the live calls, plus a demo copy with the same refusals.
  - `js/esign-site/site-data.js`: the rules.
  - `css/esign-site.css`: only what portal.css does not already have.
- **Reused from the portal:**
  - The prepare step: `js/pages/esign-prepare.js`, with a new `noBook` option that hides Order Contacts.
  - The signing page `#/sign/<link>`, the completed copy, the certificate data, and the "please sign" / "Completed" emails.
- **Database:** `supabase/migrations/20261215200000_esign_site.sql`, with its rollback in `supabase/rollbacks/`.
  - `private.esign_site_users` and `private.esign_site_invites`.
  - The public functions `esign_site_me`, `add_document`, `send`, `overview`, `cancel`, `certificate`, `users`, `invite`, `remove_user`
    and `revoke_invite`.
  - A request with no order (`signature_requests.deal_id` empty) and documents kept at `esign/<user>/<id>/<file>.pdf` in deal-documents.
- **Edge functions:**
  - `accept-invite` takes the kind `esign`.
  - `esign-room` saves an order-less completed copy in `esign/<sender>/`.
  - `outbox-send` sends the site's emails, which are on no order, from the portal mailbox.

## Setup after merge (Grok / John)

1. Apply the migration on TEST.
2. Redeploy the edge functions `accept-invite`, `esign-room` and `outbox-send`.
3. Supabase Auth > URL Configuration: add `https://testportal.clatitle.com/esign.html` to the redirect URLs, so Forgot password returns to
   the site.
4. Cloudflare (John): a redirect rule from esign.clatitle.com to https://testportal.clatitle.com/esign.html, with a proxied DNS record for
   `esign`.

## Not in this version

- **CLA templates** (a saved PDF with its boxes, where you fill in the names and send). Planned as ESIGN-SITE-2.
- **The signer's page** is the portal's signing page (testportal.clatitle.com/#/sign/...), with its own heading.
- **A real esign.clatitle.com host.** Today it is a redirect to the TEST site. A separate host comes with the production portal.
- **ID check, text-message codes, reminders.**
