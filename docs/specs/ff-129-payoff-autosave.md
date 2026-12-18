# FF-129: payoff auto-saves and updates the Settlement Statement

**Asked by:** Francis Santos (Processor). Email Dec 16 2026 1:48 PM ET (Gmail 1a2802fd2d92a272), file MD-26-97680; confirmed Dec 16 2026 2:29 PM ET (Gmail 1a280548d4515d95). Medium.

## Confirmed behaviour
- "Can we enable auto-save so the Settlement Statement automatically updates without the processor having to click Save?" Confirmed: the payoff saves automatically after each field change, no Save click, and the Settlement Statement payoff line updates.

## Change
- `js/data/payoff-autosave.js` (new): debounce/flush/validation/failure logic, no DOM.
- `js/pages/dealpayoffs.js`: on Payoffs, each change to a payoff field (typing, dates, selects, to/through and days-per-year buttons, clearing the per diem override, switching lender, Import From Commitment fills) schedules a save 700 ms after the last change; leaving the field saves at once. The save uses the existing `api.savePayoff`, which keeps the payoff's fee-ledger line (Settlement Statement / CD) in step. No page reload or file re-read; the Total Due and the page total update in place.
- A small status next to Save payoff shows Saving… / Saved, or the reason it was not saved. Invalid input (for example a line item amount with no label) is not saved and shows the validation message. A failed save says "Not saved…" and stays pending; leaving the page with a failed or invalid change asks before leaving.
- Leaving the page (tab, other page, closing the browser, hiding the tab) flushes a pending save.
- The Save payoff button stays as a manual fallback.
- No database change.
- Test: `test/test-ff-129-payoff-autosave.js`.
