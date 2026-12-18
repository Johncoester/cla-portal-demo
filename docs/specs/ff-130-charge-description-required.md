# FF-130: additional charge description is required

**Asked by:** Francis Santos (Processor). Email Dec 16 2026 1:48 PM ET (Gmail 1a2802fd2d92a272, file MD-26-97680); confirmed Dec 16 2026 2:29 PM ET (Gmail 1a280548d4515d95): "Description should be required so the amount will be added on the total".

## Confirmed behaviour
- On Accounting > Payoffs > Line Items, an additional charge that has an amount must have a description.
- The description is required so the amount is added to the total payoff.

## Before
The save already refused an amount with no description, but the live Total Due stopped updating and stayed at the old number while the description was blank, so the charge looked left out. The list gave no clear sign that the description was required.

## Change
- `js/pages/dealpayoffs.js`: heading "Additional charge description *" (red asterisk when the user can edit), red box and inline message on a charge with an amount but no description, a message under the list, and Save payoff stops before the server call. The live recalculation passes `{ forDisplay: true }`.
- `js/data/payoffs.js`: `cleanPayoff(input, opts)` skips the refusal only when `opts.forDisplay` is set, so the live total counts the charge. Saving (mock and Supabase adapters) still calls `cleanPayoff` without the option and still refuses. The refusal now names "Additional charge N" and says the description is required.
- Existing saved charges with a blank description stay counted in the total and on the Settlement Statement line; editing such a payoff asks for the description before saving again.
- No database change.

Roadmap: [ROADMAP.md](../../ROADMAP.md)
