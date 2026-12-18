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
- Database file `supabase/migrations/20261217160000_ng8_seller_ssn_yes_no_template.sql` (rollback in `supabase/rollbacks/`) adds the seller-only Yes/No question `seller_has_tax_id` to every stored personal_info version, so the answer is saved. No new queries. Needs Rule 27 review; applied on TEST only after merge.

## Saved Yes/No answer
- The Yes/No answer to "Do you have an SSN or Tax ID?" is saved with the other answers as `seller_has_tax_id`, so it follows the seller across devices once the database file is applied. The key does not contain "ssn" because the mock adapter drops any answer key containing "ssn". A saved SSN always counts as Yes. The form draws the question itself, right before the SSN box, so the stored question is not drawn twice.
- The database still checks only the stored required flags, so the new required checks run in the browser.
- Later: NG-9 adds the deceased owner's name and death certificate note when "Any vested owners deceased?" is Yes.
