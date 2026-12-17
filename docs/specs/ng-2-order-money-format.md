# NG-2: Qualia-style money formatting on the new order screen

- **Asked by:** Nathaly Guerrero (CLA processor), feedback video Dec 16 2026; confirm-back email answered "Yes, this is correct" (Gmail 1a27f96413c61b79).
- **Request:** New order screen, all money fields (sales price, loan amount, deposits). Today they don't format as you type. Auto-format with commas and cents the way Qualia does (typing 550000 shows $550,000.00).

## Behaviour
- While typing, the existing comma format stays (550,000) and the cursor stays where the user is typing.
- When the user leaves a money box, it shows $X,XXX.XX.
- Pasting "$550,000" or "550000.5" works ($550,000.00 / $550,000.50).
- A blank box stays blank. A typed 0 shows $0.00. Text that is not an amount is left as typed, and the existing save check refuses it.
- A minus sign is dropped while typing, as it was before.
- Amounts the form fills in itself (commission $ from the %) and a restored draft also show $X,XXX.XX.
- Display only: every save reads the box through moneyAmount, which ignores "$" and commas, so the stored number is unchanged.

## Fields (new order form #nof)
Purchase price, Loan amount, EMD amount, and on each agent side (Listing agent, Buyer's agent): Commission $, Buyer amount, Seller amount, Admin fee $.

## Code
- js/data/money-dollars.js: new helper (moneyDollars, showOrderMoney, showOrderMoneyAll). Uses moneyAmount from constants.js, so constants.js and its cache stamp are unchanged.
- js/pages/ordernew.js: focusout shows $X,XXX.XX on money boxes inside #nof; an input in #nof formats the other money boxes the form filled in (listeners moved out of app.js).
- js/pages/ordernew.js: a restored draft is formatted.

## NG-1
NG-1 splits EMD into Initial and Additional Deposit. Give each new box the data-money attribute and keep it inside the new order form (#nof); it then gets the comma typing and the $X,XXX.XX on leaving with no other change.

## Other screens
None. Money boxes outside #nof (file edit, TC overview, accounting) keep the comma-only format.
