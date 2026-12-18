# NG-4: red asterisks on required fields (portal login setup and client forms)

**Asked by:** Nathaly Guerrero (CLA processor). Buyer Connect video Dec 16 2026 (Gmail 1a27fcde5cfd85ad); confirm-back email Dec 16 12:19 PM ET; confirmed "Yes, confirmed" Dec 16 12:33 PM ET (Gmail 1a27feaf9bd7d706).

## Confirmed behaviour
- "Set up your portal login" (the page a buyer or seller opens from the invitation email): a red asterisk next to every required field (first name, last name, email, cell phone, password, confirm password), matching Upload identification.
- Every other buyer and seller form: every field that is already required shows a red asterisk.

## Audit (main c96bf92a)
- Intake task forms (Upload identification, Personal information, Title vesting, Lender information, Confirm HOA Information, Outstanding Mortgage Information, Home warranty, Forwarding address, How you want your proceeds, Commission information) already mark every field the template marks required, with `<span class="req">*</span>` (red, `.req { color: var(--bad); }`).
- Gap: seller Outstanding Mortgage Information refuses "Mark complete" when no mortgage is listed (unless "No mortgage on this property" is ticked), but the mortgage list had no label and no asterisk. Added the label "Mortgages" with the red asterisk.
- Gaps: no asterisk on required fields of Share Access (first name, last name, email, organization permissions), Ask for an update (topic), Profile Setting (first name), New Conversation (To), Start a conversation and Reply (subject, message), Upload documents (document type, required for buyers, sellers and agents), Document details (name), and Sign in / Forgot password / Choose a new password (email, password).
- Gaps: the public closing-time links (#/schedule, #/schedule-party) and the e-sign page already had asterisks, but plain black ones. They now use the same red mark.
- Not changed: the Social Security number box on Personal information (NG-8, waiting on Nathaly), and the agent account setup form (not a buyer / seller form).

## Change
- Display only. No validation, required flags, database or queries changed.
- Cache stamp 202612171200.
