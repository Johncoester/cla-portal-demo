# Optional "Current servicer name" on seller Outstanding Mortgage Information (MF-105)

Source: Matt Landsberg, Portal Feedback Dec 2 2026 (Matts Feed Back ticket). Confirmed Dec 2 2026, 11:20 AM ET (Gmail 1a2378f2929feda0), Seller User item 4: "add a servicer field. make it optional". Tracker row MF-105 (Requests row 555).

## What it does

On the seller task Outstanding Mortgage Information, each mortgage now has an optional "Current servicer name" box right after the lender name. It does not replace the lender name, and the seller can leave it blank. "Add another mortgage" rows have it too.

## Where the answer shows

- Staff Intake page, staff Tasks page and a finished task's read-only view: the mortgage line reads `Lender · Servicer X · Loan number Y · Type Z` (the Servicer part only when one was given).
- Accounting > Payoffs, "From the seller's Outstanding Mortgage task": a Servicer column that only appears when a seller gave one. Adding a mortgage to a payoff tab still uses the lender name as the payoff lender and adds the servicer to the payoff note.

## What stays the same

- Answers saved before this change have no servicer. They open, read and save as before; nothing is asked of them.
- The lender name, loan number, type and the older hidden lender phone (MF-104) behave as before.

## Limits

- The servicer is trimmed and capped at 120 characters. A blank servicer is never an error.
- The saved mortgages answer is one text value capped at 2000 characters on the server (unchanged). A long servicer name on many mortgages uses part of that room, the same as a long lender name.

## Database

None. The servicer is another key inside each mortgage in the saved answer; no table, function, policy or template changes. (The required Yes/No in MF-106 is a separate item with its own template version.)
