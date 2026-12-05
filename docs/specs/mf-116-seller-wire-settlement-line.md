# Seller proceeds: wire "confirm at settlement" line (MF-116)

Asked by Matt Landsberg, Dec 4 2026, 1:58 PM ET (Gmail 1a2426c754e20f51, reply to the confirm-back 1a23c7e8b18f43a0). Tracker row MF-116.

## What it does

On the seller task **How you want your proceeds**, when the seller picks **Wire transfer**, this exact line appears directly under the method question:

> We will ask you to confirm this at settlement. You may also leave this blank and provide wire information at settlement with the notary.

It shows only for Wire transfer. Check sent by FedEx and Check at settlement do not show it.

## Rules

- It is a note only. It asks nothing and saves nothing.
- The line itself changes nothing about which boxes are required. Save progress still works with the wire boxes blank.
- Account holder's address (Matt, Dec 4 2026, 7:16 PM ET, Gmail 1a2438fa9dec22f2: "account holders address only"). When Wire is chosen, the required address question that MF-092 added reads **What is the account holder's address?** instead of "What is the address associated with this bank account?". It is the same question underneath (key `bank_address`): still required, still only for Wire transfer, and an address a seller already saved is kept and shown under the new words. The bank address is no longer asked. The wording is applied everywhere the question is drawn or checked: the seller form, the staff view of the answers, the "is required" message when Mark complete is pressed, and the hosted copy of the task.
- Staff see the same line when they open the seller's task.

## How it is built

No database file. The line is added when the form is drawn (`withWireSettlementLine` in `js/data/templates.js`, called from `js/pages/dealtaskform.js`), for every version of `seller_proceeds`, so copies a seller already started show it too. The account holder wording is `withAccountHolderAddress` in the same file, used by the form, the staff answers list (`dealintake.js`), the mock check (`mock-part-tasks.js`) and the hosted task (`task-actions.js`); `accountHolderMessage` rewrites the old wording in a message from the database. The stored template (seller_proceeds v5, MF-092) is not changed. A later template version with the new stored wording is optional and would need the CRM Bot's rule 27 review; nothing depends on it. It is the same kind of note as the other grey note boxes, and it uses the same show/hide rule as the bank boxes.

## Known tension to tell Matt

The line says the seller "may leave this blank", while the bank boxes (including the address) are still required to press Mark complete. A seller who wants to wait for settlement can use Save progress, but cannot mark the task complete. Matt asked for the address to stay required, so this was not changed.
