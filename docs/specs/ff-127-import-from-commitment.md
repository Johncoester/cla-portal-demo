# FF-127: Payoff "Import From Commitment" fills Recording Info

**Asked by:** Francis, email Dec 15 2026 3:02 PM ET (Gmail 1a27b4c94f1deed0): "Under the Payoff section, when the user clicks 'Import From Commitment,' can we automatically populate all available fields in the Recording Info section from the title commitment?"
**Confirmed by:** Francis, Dec 15 2026 3:59 PM ET (Gmail 1a27b80ab8c2ed9a): "When the user clicks 'Import From Commitment,' if multiple Deeds of Trust exist, display a dropdown list showing the original mortgagee and mortgage amount for each. Once selected, populate the Recording Info section with the corresponding details."

## How it works
- Page: file > Accounting > Payoffs, a payoff tab, the **Recording Info** box. The **Import From Commitment** button was greyed out; it now works for a Processor, Preprocessor, Admin and Super admin (the roles that can edit payoffs). Everyone else (Sales, TC, read-only) does not see the button.
- Nothing is read when the page opens. The click reads the file's Deed of Trust requirements (Title tab, Schedule B-I, template "Deed of Trust (to be satisfied and released)") once.
- No Deed of Trust requirement: "No Deed of Trust requirement on this title commitment yet."
- One: filled straight away.
- Several: a dropdown, one line each, "<original mortgagee> — $<amount>" (a repeat of the same lender and amount gets "(Deed of Trust 2)"). The boxes fill when one is picked.
- Only blank boxes are filled. A typed value is never overwritten. Spaces only counts as blank. A line under the button says how many boxes were filled and how many were left as typed.
- The user presses **Save payoff** to keep it. The import itself saves nothing.
- Only Recording Info is filled. Payoff Info (loan #, lien holder, trustee) is not touched. Cert of Title # and Doc # stay as they are (they are not on the requirement).

## Mapping
| Requirement field (title_items) | Recording Info box |
|---|---|
| dot_lender | ORIGINAL MORTGAGEE |
| dot_trustee | ORIGINAL TRUSTEE |
| dot_amount | ORIGINAL MORTGAGE AMOUNT |
| dot_date | DEED OF TRUST DATE |
| dot_recorded_date | DATE RECORDED |
| dot_instrument_number | INSTRUMENT # |
| dot_book | BOOK |
| dot_page | PAGE |
| (none) | CERT OF TITLE #, DOC # |

Text is trimmed and cut to the 60-character limit of a Recording Info box.

## Technical
- `js/data/payoff-commitment-import.js`: pure rules (label, choices, fill, messages). `listDotRequirements(dealId)` in both adapters (`supabase-payoffs.js`, `mock-part-payoffs.js`): editors only; Supabase reads `title_items` (kind requirement, template_key dot_release, not deleted) with the columns above, one request, on click only.
- No database change. No RLS change: the read goes through the existing `title_items` select policy (`private.title_reader`) after the payoffs editor check.
- Test: `test/test-ff-127-import-from-commitment.js`.

## Not done
- `deal_payoffs.title_item_id` is not set on save (the payoff save does not accept that key; left for a later item if wanted).
- Satisfied or waived Deed of Trust requirements are listed too, as the confirmed request says "if multiple Deeds of Trust exist".
- Francis did not answer the Cert of Title # / Doc # and "overwrite" questions; the build keeps them untouched and fills blanks only.
