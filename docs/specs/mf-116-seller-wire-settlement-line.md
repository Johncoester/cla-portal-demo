# Seller proceeds: wire "confirm at settlement" line (MF-116)

Asked by Matt Landsberg, Dec 4 2026, 1:58 PM ET (Gmail 1a2426c754e20f51, reply to the confirm-back 1a23c7e8b18f43a0). Tracker row MF-116.

## What it does

On the seller task **How you want your proceeds**, when the seller picks **Wire transfer**, this exact line appears directly under the method question:

> We will ask you to confirm this at settlement. You may also leave this blank and provide wire information at settlement with the notary.

It shows only for Wire transfer. Check sent by FedEx and Check at settlement do not show it.

## Rules

- It is a note only. It asks nothing and saves nothing.
- Nothing about which boxes are required changes. In particular the bank address that MF-092 added stays required to mark the task complete. Save progress still works with those boxes blank.
- No label is renamed. Matt is being asked whether "the corresponding account holder address" means the account holder's address rather than the bank address MF-092 added. Any label change waits for his answer.
- Staff see the same line when they open the seller's task.

## How it is built

No database file. The line is added when the form is drawn (`withWireSettlementLine` in `js/data/templates.js`, called from `js/pages/dealtaskform.js`), for every version of `seller_proceeds`, so copies a seller already started show it too. It is the same kind of note as the other grey note boxes, and it uses the same show/hide rule as the bank boxes.

## Known tension to tell Matt

The line says the seller "may leave this blank", while the bank boxes (including the address) are still required to press Mark complete. A seller who wants to wait for settlement can use Save progress, but cannot mark the task complete. Matt asked for the address to stay required, so this was not changed.
