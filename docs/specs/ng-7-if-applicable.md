# NG-7: "If applicable" next to ground rent and front foot benefit (seller Personal information)

**Asked by:** Nathaly Guerrero (CLA processor). Email "Seller Registration & Portal Functionality", Dec 17 2026 9:51 AM ET, video SellerRegistration.mp4 (Gmail 1a2847c7dea8a6af); confirm-back sent Dec 17 10:37 AM ET (Gmail 1a284a6831b70506), item 3; confirmed Dec 17 2026 12:26 PM ET (Gmail 1a2850aa6ce2d098). Tracker row NG-7 (row 684).

## Confirmed behaviour
- My Tasks > Personal information (the seller questionnaire): "Subject to ground rent?" and "Subject to front foot benefit?" show "If applicable" in small text next to the label, because these questions may confuse Florida clients.
- Both questions stay optional (Nathaly, Gmail 1a2850aa6ce2d098: "She'd leave these optional: survey, water service provider, water meter location, ground rent and front foot benefit.").

## Where the two questions appear (checked on main b0e6ce0a)
- Seller Personal information form (`intakeFormHtml` in `js/pages/dealtaskform.js`): filled by the seller, and edited by CLA staff on the file's Tasks tab (inline intake edit uses the same renderer). Listing agents cannot fill a client's personal items, so they do not see this form.
- Read-only answers of a completed Personal information task (same file), seen by the seller, staff, and others allowed to read the answers.
- Tasks > "Intake by person" (`js/pages/dealintake.js`), the staff page with every person's answers.
- Buyer Personal information does not ask these questions (they are seller-only), so nothing changes for buyers.
- The Tasks tab's short answer list under a completed task shows raw keys, not labels; not changed.
- Admin > Task Templates lists the stored template labels; not changed (not a client screen).

## Change
- Display only: a `<span class="muted small">If applicable</span>` right after the label of the `ground_rent` and `front_foot` questions, on the form and on both answer views. The stored label, the saved answers, required flags and validation are unchanged. No database change, no new queries.
- Works on older saved copies too, because the note is tied to the question key, not the label text.
- Cache stamp 202612171405.
