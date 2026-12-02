# Remove the lender phone from seller Outstanding Mortgage Information (MF-104)

Source: Matt Landsberg, Portal Feedback Dec 2 2026 (Matts Feed Back ticket). Confirmed Dec 2 2026, 11:20 AM ET (Gmail 1a2378f2929feda0), Seller User item 3. Tracker row MF-104 (Requests row 540).

## What it does

On the seller task Outstanding Mortgage Information, each mortgage now asks for Lender, Loan number and Type. The Phone question is gone, on the first mortgage and on every "Add another mortgage" row.

## What stays the same

- Place Order's lender phone (MF-017) and the buyer Lender task's loan officer phone are different questions and are not touched.
- An answer saved earlier with a lender phone still opens, reads and saves. The phone is kept quietly with that mortgage (it is not shown on the seller's form and is never checked), so saving again does not lose it. Staff still see it on the Intake and Tasks pages, and on Accounting > Payoffs.
- Accounting > Payoffs shows its Phone column only when an older answer has a phone. Adding a mortgage as a payoff still copies the phone when there is one.
- The seller form no longer refuses an older phone that is not 10 digits (there is no longer a field to fix it).

## Display fix that came with it

The staff Intake page, the staff Tasks page and a finished task's read-only view used to print the saved mortgage list as raw text. They now show one plain line per mortgage (lender, loan number, type, and a phone only for older answers).

## Database

None. The mortgages answer is a list saved inside the task's answers; no table, function, policy or template changes.

Note: re-checked against main 3ce3c9c3 (MF-101) on Dec 2 2026; stamps now 202612022400.
