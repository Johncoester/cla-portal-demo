# Seller proceeds wire sentence (MF-095)

Asked by Matt Landsberg, Portal Feedback Dec 1 2026, 11:26 AM ET (Gmail 1a2326dd12b46efb), Seller User item 4. Confirmed Dec 1 2026, 3:16 PM ET (Gmail 1a23340d083262bb). Tracker row MF-095 (Requests row 528).

Pull request: [PR 490](https://github.com/Johncoester/cla-portal-demo/pull/490).

Matt's words: Remove the "proceeds of $5000 or more must be sent by wire transfer" because it is not our policy. This only applies to buyers providing cash to close funds.

## How it works

The sentence "Proceeds of $5,000.00 or more must be sent by wire transfer." was an info line on How you want your proceeds (seller_proceeds v2 and v3). MF-095 publishes **seller_proceeds v4**, which is v3 with that one line removed.

What stays on the seller form:

- Proceeds Instructions: Overnight Check or Wire?
- Wire transfer, Check sent by FedEx, and Check at settlement
- The seller-of-record acknowledgment and the required checkbox
- Bank name, routing number, account number and name on the account, when the seller picks a wire
- The notes question, with the same label

What does not change:

- Buyer tasks, the Cash to Close card, and accounting. A search of the portal found that sentence only on the seller proceeds template. No buyer cash-to-close note used those words, so none was edited.
- The notes label (MF-094) and bank fields. No bank address was added (MF-092).

Only an untouched to-do copy with no saved answers moves to v4. A copy that already has answers, including one in progress, stays on its current version and keeps those answers. On that older copy the sentence is still visible. v2 and v3 are not rewritten.

## Database

`supabase/migrations/20261201120000_mf095_seller_wire_note.sql` publishes v4 from the v3 row already stored in `task_templates`. Rollback: `supabase/rollbacks/20261201120000_mf095_seller_wire_note.sql`. The file is not applied on TEST by this change. It does not change sign-in, accounting figures, or who can open the form. It does change the words a seller sees, and it needs a rule 27 review before merge.

The shell cache stamp is 202611314900, so a saved copy of the seller proceeds page is not reused. The form text on TEST still comes from the database template, so the sentence stays on testportal until this file is applied.

## What is not done

- TEST still shows the sentence until the database file is applied.
- A seller who already started How you want your proceeds still sees the old sentence on that copy.
