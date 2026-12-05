# Seller Outstanding Mortgage Information: two more payoff sections (MF-115)

Asked by Matt Landsberg, Dec 4 2026, 1:58 PM ET (Gmail 1a2426c754e20f51, reply to the confirm-back 1a23c7e8b18f43a0). Tracker row MF-115. Matt: "add two more sections for additional payoffs and include the notes." Builds on MF-106 (PR 516) and replaces its "Yes/No is enough".

## What it does

On the seller task **Outstanding Mortgage Information**, when the seller answers **Yes** to "Are there any other mortgages or HELOCs on the property?", these appear under the question:

- **Additional payoff 1** and **Additional payoff 2**, each with Lender, Current servicer, Loan number and Type.
- One **Notes about the additional payoffs** box.

Answering No (or leaving it blank, or ticking "No mortgage on this property") shows none of them.

## Rules

- Every new box is optional. The Yes/No stays the only required question on the task.
- The boxes are plain text boxes, the same wording as the mortgage list (Lender, Current servicer, Loan number, Type). They are not part of the "Add another mortgage" list.
- Staff see the answers on the Intake and Tasks pages and in the finished task's read-only view, each labelled "Additional payoff 1: Lender" and so on. Boxes left blank are not listed.
- The Payoffs page does not read these new boxes yet. It still lists only the mortgages in the list above them. Matt did not ask for that.

## Who it applies to

New seller copies of the task only. A copy that is untouched (to do, nothing saved) moves to the new version. A copy with saved answers, and every finished copy, keeps its version and its answers, so nobody who already answered is blocked or asked again. The buyer Lender task and all other tasks are not changed.

## Database (needs the CRM Bot rule 27 review before merge)

- `supabase/migrations/20261204193000_mf115_additional_payoffs.sql`: publishes `mortgage_info` v4 = the active v3 questions plus eleven optional ones (two headings, eight payoff boxes, one notes box), each shown only when `other_mortgages` is Yes. Same pattern as MF-106, MF-097 and MF-109: drift check (v3 must be the active version, v4 must not exist), `lock_timeout`, only untouched to-do copies with no answers move, readback block that raises on any mismatch (14 questions, the Yes/No unchanged, every new one optional and conditional, only the Yes/No required). No function, policy, grant or table change.
- Apply only after MF-106's file (`20261202233000_mf106_other_mortgages.sql`) is applied on TEST. It refuses to run otherwise.
- `supabase/rollbacks/20261204193000_mf115_additional_payoffs.sql`: v3 active again, untouched v4 copies move back, copies with answers keep them.
- Applied once on TEST after merge, using the exact bytes. Not applied by the pull request.

## Mock

`applyMortgageInfoV4` (marker 135) mirrors the SQL for the browser mock, same pattern as `applyMortgageInfoV3`.
