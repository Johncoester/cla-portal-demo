# Bank address on seller proceeds (MF-092)

Asked by Matt Landsberg, Portal Feedback Dec 1 2026, 11:26 AM ET (Gmail 1a2326dd12b46efb). Confirmed Dec 1, 3:16 PM ET (Gmail 1a23340d083262bb). Tracker row MF-092 (Requests row 525). Pull request: [PR 495](https://github.com/Johncoester/cla-portal-demo/pull/495).

## How it works

On the seller task **How you want your proceeds**, choosing **Wire transfer** shows one more question: **What is the address associated with this bank account?**

The question is hidden for **Check sent by FedEx** and **Check at settlement**. It is required only when Wire is selected and the seller marks the task complete. Save progress still works if the address is blank. Typing an address, switching to another payout method, and switching back to Wire keeps what was typed, the same way the bank name already does. Saving a different payout method does not store the bank address, the same way it does not store the bank name.

This is seller proceeds version 4. Version 3 and older copies that already have an answer stay as they are. An untouched to-do with no answers moves to version 4.

The $5,000 wire note and the question "Anything else we should know?" are unchanged. No other task gets this question. Buyer Personal information, agent Commission information, and the processor's view of this same form keep working.

The form uses the existing task form layout, which stacks into one column on a phone.

## Database

`supabase/migrations/20261201193000_mf092_seller_wire_bank_address.sql` publishes version 4. It does not change who can see the task, and it does not change the form validator. The rollback is `supabase/rollbacks/20261201193000_mf092_seller_wire_bank_address.sql`. Neither file is applied by this change. It needs a rule 27 review before merge, and seller proceeds version 3 (CONNECT-5) must already be active on TEST.

## What is not done

- The $5,000 wire note is unchanged (MF-095).
- The notes label is unchanged (MF-094).
- No note was added to other tasks (MF-096 and MF-097).
- Not checked on TEST until the database file is applied.
