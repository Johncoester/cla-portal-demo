# Bank address on seller proceeds (MF-092)

Asked by Matt Landsberg, Portal Feedback Dec 1 2026, 11:26 AM ET (Gmail 1a2326dd12b46efb). Confirmed Dec 1, 3:16 PM ET (Gmail 1a23340d083262bb). Tracker row MF-092 (Requests row 525). Pull request: [PR 495](https://github.com/Johncoester/cla-portal-demo/pull/495).

## How it works

On the seller task **How you want your proceeds**, choosing **Wire transfer** shows one more question: **What is the address associated with this bank account?**

The question is hidden for **Check sent by FedEx** and **Check at settlement**. It is required only when Wire is selected and the seller marks the task complete. Save progress still works if the address is blank. Typing an address, switching to another payout method, and switching back to Wire keeps what was typed, the same way the bank name already does. Saving a different payout method does not store the bank address, the same way it does not store the bank name.

This is seller proceeds version 5. It is copied from MF-095's version 4 (the version without the $5,000 wire sentence) and adds only the bank-address question. Versions 1 through 3 still contain that sentence. An untouched to-do with no answers moves to version 5. A copy that already has an answer stays as it is.

The notes label is copied from version 4, so MF-094's wording is kept when that change is already applied. No other task gets this question. Buyer Personal information, agent Commission information, and the processor's view of this same form keep working.

The form uses the existing task form layout, which stacks into one column on a phone.

## Database

`supabase/migrations/20261201193000_mf092_seller_wire_bank_address.sql` publishes version 5 from the active version 4. It refuses to run unless that version 4 has no $5,000 wire sentence and no bank-address question yet. It does not change who can see the task, and it does not change the form validator. The rollback is `supabase/rollbacks/20261201193000_mf092_seller_wire_bank_address.sql`. Neither file is applied by this change. It needs a rule 27 review before merge. Apply MF-094, then MF-095, then this file.

## What is not done

- Versions 1 through 3 still contain the $5,000 wire sentence. Version 5 does not put it back (MF-095 removes it on version 4).
- The notes label is copied from version 4 (MF-094), not rewritten here.
- No note was added to other tasks (MF-096 and MF-097).
- Not checked on TEST until the database file is applied.
