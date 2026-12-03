# Required "Any other mortgages or HELOCs?" Yes/No on seller Outstanding Mortgage Information (MF-106)

Source: Matt Landsberg, Portal Feedback Dec 2 2026 (Matts Feed Back ticket). Confirmed Dec 2 2026, 11:20 AM ET (Gmail 1a2378f2929feda0), Seller User item 5. Matt: no follow-up questions if Yes ("that is enough"). Tracker row MF-106 (Requests row 556).

## What it does

The seller task Outstanding Mortgage Information gets one more question after the mortgage list: **"Are there any other mortgages or HELOCs on the property?"**, a Yes/No dropdown. It is required to mark the task complete (Save progress still works without it). Nothing else is asked when the answer is Yes.

## Rules

- Ticking "No mortgage on this property" hides the Yes/No with the other questions (the existing rule), so a seller with no mortgage is not asked it.
- Only Yes or No is accepted.
- The answer shows on the staff Intake page, the staff Tasks page and the finished task's read-only view like any other answer.

## Who it applies to

New seller copies of the task only. A copy that is untouched (to do, nothing saved) moves to the new version. A copy with saved answers, and every finished copy, keeps its version and its answers, so nobody who already answered is blocked or asked again. The buyer Lender task, Place Order and all other tasks are not changed.

## Database (needs the CRM Bot rule 27 review before merge)

- `supabase/migrations/20261202233000_mf106_other_mortgages.sql`: publishes `mortgage_info` v3 = the active v2 questions plus the one select (`other_mortgages`, required, options Yes and No, no `when`). Same pattern as MF-097 (hoa_info v3) and MF-109 (personal_info v12): drift check (v2 must be the active version, v3 must not exist, v2 must have 2 questions), `lock_timeout`, only untouched to-do copies with no answers move, readback block that raises on any mismatch. No function, policy, grant or table change.
- `supabase/rollbacks/20261202233000_mf106_other_mortgages.sql`: v2 active again, untouched v3 copies move back; copies with answers on v3 keep them (nothing deleted).
- Applied once on TEST after merge, using the exact bytes. Not applied by the pull request.

## Mock

`applyMortgageInfoV3` (marker 134) mirrors the SQL for the browser mock, same pattern as `applyHoaInfoV3`.
