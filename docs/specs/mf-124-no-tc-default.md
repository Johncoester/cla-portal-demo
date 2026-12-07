# Transaction coordinator: none by default, a button to add one (MF-124)

Asked by Matt Landsberg, Dec 6 2026, 11:27 AM ET (Gmail 1a24c2ea923a7ccb): "make the default to have no Transaction Coordinator but a select button to add the Transaction Coordinator and their details. Currently it gets stuck if I have no transaction coordinator." Confirmed Dec 6 11:39 AM ET (Gmail 1a24c3a0d255731f). Tracker row MF-124. Priority: high (bug).

## What was wrong

An agent's **My Agent Profile** always showed the open "Add a transaction coordinator" form, and the first-time Save button said "Save and add coordinator" and sent the agent to that form with nothing to press to carry on. An agent with no coordinator had no clear way past it. Matt did not say which screen; this is the one agent screen that asks for a coordinator on the way in (Place Order and the file Contacts list already treat a coordinator as optional). If he means another screen, tell us which.

## What it does now

- The agent starts with **no coordinator**. The list says "No transaction coordinator is linked to this agent. That is fine; add one only if you work with one."
- The details form (pick someone already saved, or first name, last name, email, phone, company) stays closed until the agent presses **Add a transaction coordinator**. **Cancel** closes it. After adding, the form closes and the button reads **Add another transaction coordinator**. Remove puts the agent back to none.
- The first-time Save button says **Save and continue** (it said "Save and add coordinator") and still goes to the same step (`#/profile?addCoordinator=1`), which now also has **Continue without a coordinator** (to Open Orders).
- Bad input (blank name and company, a bad email or phone, the agent's own email) shows the same plain messages as before, adds nothing, and keeps what was typed.
- The same closed-by-default list shows when CLA staff open an agent's record (Contacts and User List). Staff Profile Setting, buyers and sellers are unchanged.

## How it is built (no SQL)

`js/pages/agent-tc-panel.js` (closed form, Add / Cancel buttons, label follows the list), `js/pages/profile.js` (first-time label, Continue link shown on the step), one CSS rule in `css/portal.css`. Test: `test/test-mf-124-no-tc-default.js`. FF-111's test only changes the first-time button label (rule 5, explained in the PR).
