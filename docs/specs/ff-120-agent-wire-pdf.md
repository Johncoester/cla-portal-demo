# Wire instructions PDF on My Agent Profile (FF-120)

**Asked by:** Francis Santos. Email Dec 9 2026, 5:59 PM ET (Gmail 1a25d08e7d92de9f, reply to "[Written by AI] Your feedback on recent TEST portal changes"); confirmed Dec 9 2026, 6:28 PM ET (Gmail 1a25d2326bf0e5eb): "A. Yes B. Yes C. Additional". Signed in as a Buyer Agent on TEST.

## What she asked

"Under their profile, there is a Commission Wire Instructions section where they can save their banking information. Can we also add an option to securely upload their wire instructions (PDF)?"

- A. Only the agent and CLA staff see the PDF, the same as the typed fields.
- B. When the agent picks Wire on the Commission information task (and the saved instructions, "Send to the wire instructions previously provided?"), the PDF is attached to that task automatically.
- C. The PDF is in addition to the typed bank fields, not instead of them.

## How it works

**My Agent Profile > Commission wire instructions.** Under the four typed fields there is "Wire instructions PDF (optional)": Upload a PDF, View PDF, Remove PDF. PDF only, up to 10 MB. A renamed picture or Word file is refused before anything is uploaded, in plain words. Uploading another PDF replaces the saved one (the old file is deleted). The section shows on every agent's profile (buyer's agent and listing agent).

**Commission information task (buyer's agent).** When the agent chooses Wire, the MF-130 question "Send to the wire instructions previously provided?" now also names the saved PDF ("Yes attaches a copy to this task for CLA Title"). The question shows when the agent saved typed details, a PDF, or both. Yes fills the typed details (if any) and, on Save or Mark complete, attaches a copy of the PDF to the task. No, or another payout method, takes the PDF off the task on the next save. The same PDF is never copied twice.

**What staff see.** On the Commission task (page or Tasks tab), a "Wire instructions PDF" box: "The agent attached their saved wire instructions: name (size), date. [View PDF]". View PDF opens a 2-minute signed link in a new tab.

## Who can see what

| Who | Profile PDF | Copy on the Commission task |
| --- | --- | --- |
| The agent who owns it | open, replace, remove | open (cannot delete: it is what they sent) |
| CLA staff who can open the file (Processor, Preprocessor, TC staff, Sales on the file, Admin) | no (same as the typed profile fields: staff never read those) | open |
| Another agent (other side, or not on the file) | no | no |
| Buyer, seller | no | no |
| The agent's outside transaction coordinator | no | no |
| Signed out | no | no |
| Super admin "View as" the agent | name only, cannot open or change | no |

Profile copy: `agent-wire-pdfs/<agent id>/profile/<random>.pdf`. Task copy: `agent-wire-pdfs/<agent id>/tasks/<task id>/<random>.pdf`. The bucket is private (no public URL), 10 MB, `application/pdf` only.

## Database

`supabase/migrations/20261209200000_ff120_agent_wire_pdf.sql` (rollback `supabase/rollbacks/20261209200000_ff120_agent_wire_pdf.sql`). Needs MF-130 applied first.

- Bucket `agent-wire-pdfs` (private, 10 MB, PDF only).
- Tables `public.agent_wire_pdf` (one per agent) and `public.task_wire_pdf` (one per task): RLS on, no policy, no grant.
- Functions (signed-in only): `get_my_wire_pdf`, `save_my_wire_pdf`, `clear_my_wire_pdf`, `get_task_wire_pdf`, `attach_my_wire_pdf_to_task`, `detach_my_wire_pdf_from_task`.
- Storage policies `agent_wire_pdf_read`, `agent_wire_pdf_insert`, `agent_wire_pdf_delete` on `storage.objects`, this bucket only, through one helper `private.agent_wire_pdf_object_ok(name, op)`. No update policy.
- The rollback removes the policies, functions and tables. The bucket and its files stay (Supabase refuses direct deletes); nobody signed in can open them after the rollback.

## Speed

- My Agent Profile: one more small read (`get_my_wire_pdf`), sent at the same time as the existing masked read and not awaited before the typed fields work. No file is downloaded.
- Commission task: one small read (`get_task_wire_pdf`) that starts with the task row (the same early start as the saved wire default), and runs alongside the saved default read. No file is downloaded until View PDF is clicked.
- Saving the task with Wire + Yes copies the PDF once (download + upload, then one call). Later saves skip it.

## Not done / questions

- The listing agent's Commission task: MF-130 asks the wire question on the buyer's agent task only, so the PDF is attached there only. The listing agent can still save a PDF on their profile. Should the listing agent's task ask the question and attach it too?
- Staff do not get a separate copy in Documents; the PDF is shown with the task. Say if it should also be filed in Documents (staff only).
