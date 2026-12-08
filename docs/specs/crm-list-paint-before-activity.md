# CRM list paint before Last Activity (fix B)

Owner: CRM. Asked Dec 7 2026. No tracker row was named. Builds on fix A (the Clients list speed change) and merges after that pull request. TEST only. No database file. No change to who can see a client or a deal.

## What was slow

On TEST, the Clients and Deals lists wait for last-activity stamps before they paint. That read is `crm_activities`, in chunks, after the list itself is already back. In the TEST edge log that wait is about 0.8 seconds on Clients and about 0.3 seconds on Deals.

## How it should work

- The Clients list paints when the contact list is back. It does not wait for the activity stamps. The Deals list paints when the deal list and the order fields are back. It does not wait for the activity stamps.
- Last Activity Time, and Last Activity By when that column is on, fill in when the stamps arrive. The cells update in place.
- The row order does not change when the stamps arrive, unless the list is sorted by Last Activity. A filter that does not use Last Activity does not change either.
- If the person sorts or filters by Last Activity before the stamps arrive, the list does not pretend those rows are the answer. It keeps the previous correct rows and says the sort or filter will apply when Last Activity arrives. When the stamps arrive, that sort or filter is applied once. The rows may move then. That is the only time they move because of this read.
- A CSV download that shows Last Activity, or that is sorted or filtered by it, waits for the stamps and then downloads the same rows the finished list shows.
- Mass update follows the rows on screen. An activity filter is not part of that set until the stamps are in, so it cannot update the wrong records.
- A custom view still loads the full list, stamps included, before it applies its criteria. The records it shows are the same as before.
- The column chooser can still show or hide Last Activity. Hiding it does not change which rows are in the list.
- Leads and Companies still wait for their own activity read, the way they do today. Their screens keep working. Deals keep the same filters, the same columns, and the same access rules.

## Measured on a fake client

Not the TEST clock. Each request waits 100 ms for a CORS preflight and 100 ms for the request. 3,600 fake clients. 180 fake deals. The clock starts at the shared owner and settings read, the same read every CRM page does.

Before is fix A. The rows appear when the stamps are done, so time-to-rows-visible and time-to-complete are the same. Clients: 828 ms. Deals: 605 ms. Fix A's Deals figure of 403 ms left out that shared read (about 200 ms).

After is this change. Clients: rows visible at 442 ms, complete at 809 ms. Deals: rows visible at 427 ms, complete at 610 ms. The total work is about the same. The rows are on screen for the whole activity read. A name sort and a closing-date sort do not reorder when the stamps fill in.

## Not in this change

- A list of about 110,000 clients. This change does not page that read. That is fix D.
- No new database function. No change to who can see a client, a company, or a deal.
- The shell, the adapter, and the stylesheet are not rewritten. Only the cache-stamp pins on the CRM import chain move, so a saved copy of the old list is not reused. The stylesheet pins stay on the stamps already on main.
