# FF-131: a blank To date gives $0.00 additional interest

**Asked by:** Francis Santos (Processor). Email Dec 16 2026 1:48 PM ET (Gmail 1a2802fd2d92a272, FF-128 retest on MD-26-97680); confirmed Dec 16 2026 2:29 PM ET (Gmail 1a280548d4515d95, answer 1 "Yes"). High.

## Confirmed behaviour
- When the TO date is blank, days = 0 and additional interest = $0.00. The total payoff stays at the amount without additional interest, and the Settlement Statement payoff line does not include interest.
- Francis's example: FROM 12/28/2026, TO blank, per diem $9.70. Before: "Per diem $9.70000 x 2 days = $19.40", Additional Interest 19.40, Total Due $119,925.03. Expected: additional interest $0.00, total $119,905.63.
- FF-128 (both dates entered) stays the same.

## Before
`payoffCalc` filled a blank TO from the payoff's good-through date, or else the file's closing date, so a blank TO still counted days.

## Change
`js/data/payoffs.js`: `payoffCalc` uses only the entered TO date (`c.to`). A blank FROM still defaults to the interest date, as in FF-128 example 1. Every place the calculation runs goes through `payoffCalc`: the Payoffs panel and its live recalculation (`js/pages/dealpayoffs.js`), the saved payoff view and log, and the fee-ledger line that the Settlement Statement shows (`syncFee` in the Supabase and mock payoff parts). No database change.
