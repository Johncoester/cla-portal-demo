# CRM Clients list speed (fix A)

Owner: CRM. Asked Dec 7 2026 from a TEST edge log of the Clients list. No tracker row was named. TEST only. No database file. No change to who can see a client.

## What was slow

On a warm tab, the Clients list was about 1.95 seconds from the server's point of view, in 8 serial hops. The database time inside those hops was about 0.26 seconds.

After the contact list came back, the page waited for every company (and that list's activity read), then for the views bar. Neither read needs the contact rows. The company list is only the picker on Create and Edit.

Last Activity Time is filled from `crm_activities`, 150 ids at a time, 6 requests at a time. Each of those requests paid its own CORS preflight. That was about 0.8 seconds. The company list plus the views bar was about 0.55 seconds.

## How it should work

- The Clients list starts the views bar with the contact list. The rows, the order, and the views bar are unchanged.
- The company list is not read when the Clients list opens. It is read when Create or Edit opens. The form shows Loading… until that list is back, then the company picker is filled. A failed company list says the list did not load and to close and try again. It does not open a picker with no companies.
- If the contact list fails, that error is the one the page shows. A views read that already started is ignored.
- Last Activity Time still comes from the same activity rows, in chunks of 150. Up to 12 of those requests run at once. The row order and the newest stamp stay the same. Leads, Companies, opportunities, and Deals use this same reader, so they get the same 12. Their screens do not change.
- Leads still load companies, then views. Companies still load the company list, then views. Deals still start filters, deals, and the views bar together.

## Measured on a fake client

Not the TEST clock. Each request waits 100 ms for a CORS preflight and 100 ms for the request. 3,600 fake clients make 24 activity chunks, which is the size that matches the log's about 0.8 seconds of activity at 6 at a time. 180 fake deals make 2 activity chunks, which still fit in one wave at 6 and at 12.

The Clients list reads, after the shared owner and settings read, were 8 serial hops before and 3 after. With that shared read included, the harness measured 9 hops and 1,818 ms before, and 4 hops and 812 ms after. Companies are not in that list. Deals stayed at 2 hops and 403 ms.

## Not in this change

- A list of about 110,000 clients. This change does not page that read and does not change how those rows are built. That is fix D.
- No new database function. No change to who can see a client, a company, or a deal.
- The shell, the adapter, and the stylesheet are not rewritten. Only the cache-stamp pins on the CRM import chain move, so a saved copy of the old Clients page is not reused. The stylesheet pins stay on the stamps already on main.
