# NG-3: accept and auto-format phone numbers with dashes

**Asked by:** Nathaly Guerrero (CLA processor). Feedback video Dec 16 2026; confirm-back email sent Dec 16 10:50 AM ET (Gmail thread 1a27f8c48a7cd2c5); confirmed "Yes, this is correct" Dec 16 11:01 AM ET (Gmail 1a27f96413c61b79).

## Confirmed behaviour
- New order screen phone fields (buyer, seller, agents, lender, entity representative, other parties): a phone typed with dashes, like 305-555-1234, is accepted.
- A number typed without dashes is auto-formatted to 305-555-1234.

## What was found
- Typing already worked on main: every phone box (type tel or data-phone) formats while typing (`phoneTyping` in `js/data/constants.js`, listener in `js/app.js`). In Nathaly's video the buyer phone 1234567895 shows as 123-456-7895 and the seller phone as 598-745-6321.
- Gaps: a number pasted as (305) 555-1234 into a box with maxlength 12 (spouse phones, Offices main phone, scheduling agent phone) was cut to 12 characters before formatting, leaving 8 digits, which is then refused. A number put in by the browser (autofill) or set without typing stayed as (305) 555-1234 until saved.
- The checks (`phoneOk`) and the database (`private.fmt_phone`, triggers on contacts, profiles, deals lender phone, entity representative phone) already accept dashes, dots, parentheses and +1 and store xxx-xxx-xxxx. No CHECK constraint rejects dashes.

## Change
- `js/app.js`: a pasted phone is formatted from the full pasted text; a phone filled in by the browser (change) and a phone box the user leaves (focusout) are formatted as xxx-xxx-xxxx.
- Storage stays xxx-xxx-xxxx, as before. No database change.
- Extensions (x123) were not accepted before (the database refuses them) and still are not.
