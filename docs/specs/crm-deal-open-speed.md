# CRM deal open and Deals list speed

Owner: CRM. The lead approved fixes A, B, and D together on Dec 4 2026. TEST only. No database file. No change to who can see a deal.

## What was slow

Opening deal 97386 from the Deals list, already signed in, took 1.45 s on TEST. The disbursement row and the staff row each took about 950 ms, and the page waited for one before it asked for the next.

The Deals list asked for filters, then the deals, then the views bar, one after another.

## How it should work

- Opening a deal starts the disbursement row and its change log together with the deal. The log and the row do not wait for each other. The deal page still shows the same sections in the same order.
- A missing or failed disbursement read still opens the deal. The section stays empty. The database error is not shown.
- The usual Deals list (no owner and no client in the address) starts the filters, the deals, the order fields, and the views bar together. The list still draws only after those answers are in, in the same order as before.
- An address that already names an owner or a client still waits until the portal knows whether this person sees every deal. A salesperson's list does not ask for someone else's deals. An admin's list still sends the owner or client they picked.
- One failed read still stops the page the same way it does today. A later read that was started early is ignored when an earlier one failed.

## Not in this change

- Lead save and company save. Each save is one write. The name lookup after a lead save uses the owner list already loaded with the page. A company save does not read anything else before it finishes. After Save, the page loads the record again, and that reload still walks its reads one after another (the lead, then its files, notes, and meetings, then every company when the person can edit; a company loads every company, then the detail, then files, notes, and pipeline). Those reloads were not changed.
- No new database function. The disbursement values are not folded into the one-deal read.
- The hidden-tab pause before the first request is unchanged. That lives in the shared page shell.
