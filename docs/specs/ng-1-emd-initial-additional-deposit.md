# NG-1: EMD split into Initial Deposit and Additional Deposit

**Asked by:** Nathaly Guerrero (CLA processor). Video 12/16/2026; confirm-back email (Gmail 1a27f8c48a7cd2c5); confirmed "Yes, this is correct" Dec 16 2026 11:01 AM ET (Gmail 1a27f96413c61b79).

## What was asked
New order screen, Earnest money deposit. Today there is one EMD field. Split it into two fields: Initial Deposit and Additional Deposit.

## How it works
- **Initial Deposit** is the existing EMD amount (`deals.emd_amount`). Existing files keep their value.
- **Additional Deposit** is new (`deals.emd_additional_amount`, blank = none, 0 or more).
- Both fields appear on Place Order (Lender & Loan step, and the review), Edit order details on the file, Accounting > Basic Info > Earnest money, and the TC Contract info window.
- Where one EMD figure is a total, it is Initial + Additional: the TC dashboard "Outstanding / overdue EMDs" card, the settlement / accounting Deposit (CD line L.01) and its cash-to-close table, the sample cash to close, the EMD box clients and agents see on the file, and the default "EMD received amount" for the TC. The file glance that clients and agents see lists both deposits.
- "EMD held by = No EMD" sets both deposits to 0. A refinance has neither (the database refuses an Additional Deposit on a refinance).
- "Deposit already paid to the seller" cannot be more than the total EMD.
- Who sees and edits them: the same as the current EMD field. Reading follows the file's row rules; the new column is granted to signed-in users exactly like `emd_amount`. Editing stays with the roles that edit the EMD today (Processor, Preprocessor, Admin / Super admin on the file and accounting; the TC through the Contract info window).

## Not in this change
- Money input formatting (NG-2).
- The agent's own "Earnest deposit amount" answer on the agent transaction information task stays one amount.
- Task Builder "EMD not received" checks whether the EMD is marked received, not the amount, so it is unchanged.

## Database
`supabase/migrations/20261216130000_ng1_emd_additional_deposit.sql`; rollback `supabase/rollbacks/20261216130000_ng1_emd_additional_deposit.sql`. Adds the column, two checks, the column grant, and `public.set_deal_emd_additional(deal, amount)` for the TC Contract info save (same checks as `update_tc_contract`).
The portal code reads the new column, so the database file must be applied on TEST right after the merge.
