# NG-9: deceased owner's full legal name on the seller questionnaire

Source: Nathaly Guerrero (Processor), SellerRegistration.mp4, Gmail 1a2847c7dea8a6af. Confirmed Dec 17 2026 12:26 PM ET, Gmail 1a2850aa6ce2d098 (item 4):
"Any vested owners deceased, with Yes revealing a required field for the deceased owner's full legal name plus a note asking for the death certificate."
Tracker row NG-9 (Requests row 686).

## How it should work
- On the seller's Personal information, "Any vested owners deceased?" stays as it is.
- Yes shows a required text box, "Deceased owner's full legal name", with a red asterisk, right under the question.
- Right under that box a note says: "Please upload a copy of the death certificate in Documents."
- No or blank hides both, and the name is not required.
- Mark complete is blocked while Yes is chosen and the name is blank. Save progress still saves partial answers.

## What's built
- `js/data/templates.js`: two seller-only questions after `deceased_owners`: `deceased_owner_name` (text, required, `when` deceased_owners = Yes) and `deceased_owner_note` (info note, same `when`).
  The existing conditional-question behaviour hides them and the existing required check blocks Mark complete.
- Database file `supabase/migrations/20261217154000_ng9_deceased_owner_name.sql` (rollback in `supabase/rollbacks/`): adds the same two questions right after `deceased_owners`
  on every stored personal_info version that asks it (TEST today: v6 to v12). Needed because `save_task_form` keeps only answers whose key is on the copy's stored template.
  Copies are not moved and saved answers are not changed. Needs Rule 27 review. Not applied by the PR.
- The name shows for the processor on the Tasks tab seller section, on the completed read-only view and on Intake by person, because those read the stored template's questions.

## Missing
- Not yet checked on TEST. The database file must be applied on TEST after merge before the item is marked Live.
- The required check for Mark complete runs in the browser and in the database (the stored `req` flag), once the database file is applied.
