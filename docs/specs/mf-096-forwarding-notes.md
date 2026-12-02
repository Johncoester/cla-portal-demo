# Additional instructions on the seller Forwarding address task (MF-096)

Source: Matt Landsberg, Portal Feedback Dec 1 2026, 11:26 AM ET (Gmail 1a2326dd12b46efb), Seller User item 5. Confirmed Dec 1, 3:16 PM ET (Gmail 1a23340d083262bb). Tracker row MF-096 (Requests row 529).

Verbatim: For the forwarding address under the seller tasks, include "Additional instructions or notes" field.

## What it does

On the seller Forwarding address task, a new box labeled Additional instructions or notes sits under the address questions. It is optional. Saving it and opening the task again shows the same words. Leaving it blank is allowed.

## What stays the same

- The street, apartment, city, state, ZIP, date, and phone questions keep their current labels.
- Confirm HOA does not get this box (that is MF-097).
- A Forwarding address copy that already has saved answers stays on its current version, so those answers are not rewritten.
- A buyer does not get this task. A processor can still open the seller's copy.
- A failed save does not wipe answers already stored, and the form stays on the screen with what was typed.

## Database

`supabase/migrations/20261201130000_mf096_forwarding_notes.sql` publishes forwarding_address version 2 from version 1 by appending the optional notes question. Only untouched to-do copies with no answers move to version 2. The readback looks at the live Confirm HOA form only, so an inactive older HOA version that already has this label does not block it. Rollback: `supabase/rollbacks/20261201130000_mf096_forwarding_notes.sql`. No RLS, GRANT, or function change. Not applied by the pull request.

This database file needs a rule 27 review before merge.
