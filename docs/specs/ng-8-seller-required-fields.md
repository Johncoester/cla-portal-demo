# NG-8: required fields on the seller questionnaire

- **Asked by:** Nathaly Guerrero (Processor), SellerRegistration.mp4 (Gmail 1a2847c7dea8a6af); confirmed Dec 17 2026 12:26 PM ET (Gmail 1a2850aa6ce2d098), item 4.
- **Tracker:** NG-8 (row 685).

## Required (red asterisk; Mark complete blocked until answered)
Citizenship; Date of birth; "Do you have an SSN or Tax ID?" (Yes reveals a required SSN / Tax ID box; No needs no number); Currently getting divorced?; primary residence; Property is homestead?; Property has tenants at/after closing?; Any vested owners deceased?; In-state resident?; Name changed since purchase?; Ever declared bankruptcy?.

## Optional (unchanged)
Existing survey; Water service provider; Water meter location; Subject to ground rent?; Subject to front foot benefit?.

## Change
- The required marks are applied when the seller's Personal information form is drawn (every saved version of the task), only for Client-Seller copies. Buyer copies are unchanged.
- Mark complete (and Save and keep complete) on that form stops in the browser before any request when one of these is missing: the missing questions are highlighted and a message lists them. Save progress is never blocked.
- The SSN box keeps its input, Save Social Security number button, separate encrypted storage and masking (MF-110). A seller who already saved an SSN sees Yes with the saved number shown as before.
- No database change and no new queries.

## Known gap
- The Yes/No answer to "Do you have an SSN or Tax ID?" is not a stored form answer: the database drops answers that are not on the template, and adding one needs a database change. It is remembered on the device that answered (browser storage). A saved SSN always counts as Yes. On another device, a seller who answered No is asked again before Mark complete.
- The database still checks only the stored required flags, so the new required checks run in the browser.
- Later: NG-9 adds the deceased owner's name and death certificate note when "Any vested owners deceased?" is Yes.
