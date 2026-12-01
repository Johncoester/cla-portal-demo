# Additional instructions on Confirm HOA Information (MF-097)

Source: Matt Landsberg, Portal Feedback Dec 1 2026, 11:26 AM ET (Gmail 1a2326dd12b46efb), Seller User item 6. Confirmed Dec 1 2026, 3:16 PM ET (Gmail 1a23340d083262bb). Tracker row MF-097 (Requests row 530).

## What it does

On the seller task Confirm HOA Information, an optional box labeled "Additional instructions or notes" sits under the existing HOA questions. The seller can leave it blank. What they type is still there after they save and open the task again.

## What stays the same

- Forwarding address is not changed (that request is MF-096).
- A Confirm HOA copy that already has saved answers keeps that version and those answers.
- Ticking "No HOA or condo association" still hides the other HOA questions, including this notes box, the same way Notes hides on Home warranty.
- Buyers do not get this task. A processor and the listing agent still open the seller's copy the way they do today.

## Database

`supabase/migrations/20261201210000_mf097_hoa_notes.sql` publishes hoa_info v3 from v2 by adding one optional textarea. Only untouched to-do copies with no answers move to v3. Rollback: `supabase/rollbacks/20261201210000_mf097_hoa_notes.sql`. No RLS, GRANT, or function change. Not applied on TEST by this change. Apply it after the Forwarding address notes file (MF-096), because that file's check looks at the live HOA form.
