# CRM save reload

Owner: CRM. Asked Dec 5 2026 from a trace of TEST. No tracker row. TEST only. No database file. No change to who can see a lead or a company.

## What was slow

After Save on a lead, the page loaded the lead, then its files, notes, and meetings, then every company when the person can edit, then the emails, then every lead for the previous and next arrows. On TEST that took about 2.8 seconds. The save itself was one update.

After Save on a company, the page loaded every company, then the detail, then the files, notes, and pipeline, then the emails. On TEST that took about 4.7 seconds. The save itself was one update.

## How it should work

- The lead reload starts the lead, its files, its notes, its meetings, its emails, and the lead list together. The page still draws the same sections in the same order.
- Every company is loaded only after the lead comes back still open, and only when this person can edit. A converted lead is not asked for every company. A person who cannot edit is not asked for every company.
- The company reload starts the company list, the detail, the files, the notes, the pipeline, and the emails together. The page still finds the company in that list, the same way as before.
- A salesperson is not asked for another person's records. The lead list and the company list are the same reads as before.
- A missing lead still says "Lead not found." A missing company still says "Company not found." A failed file read still fails the lead page. A failed detail still fails the company page. A failed email read still opens the page. A read that was started early is ignored when an earlier one failed, and it does not leave an unhandled error.
- The previous and next arrows, Convert's company list, the notes, the files, and the pipeline stay on the page.

## Not in this change

- No new database function. The company header still comes from the full company list, because that is where the owner name and the other header fields are filled in. The arrows still come from the full lead list. Dropping either list would change the page.
- The save itself is unchanged. A lead save is one update. A company save is one update.
- No SQL, no permission change, and no change to the mock data.
