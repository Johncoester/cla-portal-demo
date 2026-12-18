# FF-132: Signing address for a Mobile notary closing-time proposal

**Asked by:** Francis Santos (Processor). Email Dec 17 2026 12:52 PM ET (Gmail 1a2852264d1785d1, file VA-26-97492, Buyer and Seller). Confirmed with answers Dec 17 2026 1:27 PM ET (Gmail 1a28542a12042a09).

## Request
"can we add a separate Signing Address field where the buyer or seller can enter their preferred signing location instead of having to enter it in the Note field?"

## Confirmed answers
1. Required when Mobile notary is picked: Yes.
2. Start pre-filled with the property address: No (starts blank).
3. Where the processor sees it: both, on the closing appointment on the file and in the notification.

## Before
The "Propose a closing time" window had only Date and time, Where, the CLA office picker, and a free-text Note ("e.g. mornings only"). A mobile notary signing location had to go in the Note.

## Change
- `js/pages/dealclosing.js`: the "Propose a closing time" window gets a "Signing address *" box. It shows only when Where = Mobile notary, starts blank, and is required. Saving with it blank is blocked. The proposals table shows "Signing address: ..." under Where, for staff and for the proposing side.
- Who can propose: Buyer, Seller, Buyer Agent and Listing Agent (`canPropose`). They all use the same window, so all get the field. Staff cannot propose (they schedule directly), so staff are unchanged.
- `js/data/mock-part-matt.js`: saves `signingAddress` on a Mobile notary proposal, refuses a blank one, and adds " - Signing address: ..." to the processor notification.
- `js/data/supabase-adapter.js`: sends `p_signing_address` to `propose_closing`.
- Database: `closing_proposals.signing_address` (text, default ''), and `propose_closing` / `private.rpc_propose_closing` take an optional `p_signing_address`. A Mobile notary proposal with a blank address is refused; other places store ''. The processor notification title gets " - Signing address: ...". Rollback: `supabase/rollbacks/20261217150000_ff132_mobile_notary_signing_address.sql`.

## Not changed
- The processor's Schedule / Change the scheduled closing window and its FF-063 #3 notary address (street, city, state, ZIP typed by the processor).
- Confirming a proposal does not copy the client's signing address into the scheduled closing.
