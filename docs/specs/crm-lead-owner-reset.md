# CRM edit form keeps Owner and Company (CRM-LEAD-OWNER-RESET)

## What was going wrong

On a lead, Edit opened with Owner set to Unassigned and Company set to (none), even when the record already had both. Saving any other field, such as City, wrote those blanks back. On TEST that cleared Sloan Demo as the owner of Aaron Kowalski.

The same selects are on the client and company edit forms.

## What the user sees now

Edit opens with the owner and the company that are already on the record.

- The owner is selected even when that person is not in the usual owner list (for example a Sales Team user who already owns the record).
- The company is selected when the stored id matches a company aside from letter case, or when the record only has the company name.
- Saving a different field does not clear Owner or Company. A blank choice is saved only when the person actually picks Unassigned or (none).

Leads, Clients, and Companies all do this. An opportunity still has no Edit form. That stays a separate proposal.

## How to test

Sign in on testportal.clatitle.com as someone who can change the record.

1. Open a lead that has an owner and a company. Click Edit. Owner and Company show the current values, not Unassigned or (none).
2. Change City and save. Owner and Company are unchanged.
3. Repeat on a client and on a company.
4. On a lead, open Edit, set Owner to Unassigned, and save. The owner becomes Unassigned. That is the one case that clears it.

## What's not done

Aaron Kowalski's owner was already cleared on TEST before this fix. Putting Sloan Demo back is a data correction, not part of this change. No database file.
