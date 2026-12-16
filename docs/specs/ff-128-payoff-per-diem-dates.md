# FF-128: payoff additional interest follows the From and To dates

**Asked by:** Francis Santos. Original email Dec 15 2026 4:08 PM ET (Gmail 1a27b89c15948d86); confirmation Dec 16 2026 9:35 AM ET (Gmail 1a27f478a248fa38). High.

## Confirmed behaviour
- Days = TO - FROM (the two ends are not both counted).
- The dates set the sign: TO earlier than FROM gives a negative adjustment that reduces the payoff; TO later gives a positive adjustment that increases it. Same day = 0.
- The adjusted payoff total carries to the Settlement Statement automatically (the payoff's fee-ledger line is updated on save, as before).

## Examples
- Interest calculated to 12/28/2026 (FROM defaults to it), TO 12/24/2026, per diem $9.79: -4 days, -$39.16.
- FROM 12/29/2026, TO 12/15/2026, per diem $30.15: -14 days, -$422.10.

## Before
Saving a TO date before the FROM date was refused ("the TO date is before the FROM date"), and the day count was 0 whenever TO was before FROM, so the earlier saved dates stayed and the portal kept showing the old +1 day ($9.79).

## Change
`js/data/payoffs.js`: `cleanPayoff` accepts TO before FROM; `payoffCalc` uses the signed day count from date-only UTC math (`Date.parse(...T00:00:00Z)`), so no timezone off-by-one. No database change: the calculated additional interest is not stored; only a typed override is stored in `additional_interest` (still >= 0).
