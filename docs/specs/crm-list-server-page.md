# Clients and Deals lists at real scale (fix D)

**Requested by:** the lead, Dec 7 2026. No tracker row was named. This is the follow-up the lead called the real risk: the lists at about 110,000 clients and 22,000 deals.

**Status:** In progress. Pull request 567. Not applied on TEST. Not Live. This merges after pull requests 550, 555, 557, and 563. It depends on 563. The branch also includes the list-paint work from 557 so the page code does not have to be rewritten after that pull request merges.

## What the user sees

Clients and Deals open on one page of rows. The records-per-page control is the same (10, 20, 30, 40, 50, or 100). Search, the drop-downs, the date filters, the column sort, and a saved view's criteria still apply to every matching record, not only the rows on screen.

The line under the table says how many match in all. Next and Previous move one page at a time.

Select all matching still means every match. Update a field and the email draft use that full set. Change owner and create task stay on the rows you checked on this page, as they do today.

Export CSV on Clients downloads every filtered client. The download is built in batches, not one giant request.

Last Activity still appears after the names are already on screen. If you sort or filter by Last Activity, that request goes to the server with the rest of the filter.

On Deals, the Client box is a name search. It offers up to 20 matches. It does not load every client before the deals appear. The lender, loan officer, transaction coordinator, and processor names fill in for the rows on the page after the deal names are up.

Leads and Companies are unchanged.

A saved view stays on this paged list only when every criterion is a field, an operator, and a field type the page read compares the same way as the list on screen (including a date such as the current year, a status of Active or Cold, a loan amount, and a deal stage). A text custom field uses the text operators. A number, date, list, or checkbox custom field opens the full list, because the page read only compares custom fields as text. Anything else it does not compare that way, such as a lender name or who created the row, opens the full list instead, so the view cannot come back short.

On the paged lists, a column the page cannot order has no sort arrow. Deals can be ordered by the file, the dates, the amounts, the stage, the status, the place, and the transaction type. A blank county or city sorts last, same as the list. Clients can be ordered by the name, the company, the contact fields, the place, the tags, the owner, and a text custom field. A blank on those client columns sorts last in both directions, same as the list. A blank client name does too, including the first page when the list opens on Client Name. A number custom field has no arrow on the paged list. The other columns stay visible and are not presented as sorted.

Deal search uses the same words as the deal list: the file name, the file number, the address (including a blank zip, which leaves a space), the client, the buyer and listing agents, the owner and the other sales reps (including "removed"), the source label and the contact on that source, the state, the lender (the company on the file when the lender name is blank), the loan officer, both transaction coordinators, and the processor. It does not search the raw source code, so a search for an underscore does not match "buyer agent." A percent sign in the search is a percent sign, not every deal. The page read was checked against the on-screen list for 2,370 field, operator, and type cases, with no differences on the ones it claims to handle. Client search matches the name, email, company, phone, place, role, and tags. It does not search the notes. Custom fields in that search are only the active ones that are not encrypted and are text, a long note, email, phone, or a web address. A custom-field filter of "none" means the field is blank.

## What is stored

Nothing new is stored. No table, index, or permission rule is added or changed.

`crm_contact_page` gains a filter argument (limit, offset, and a filter document). The older four-argument page read is still there. `crm_deal_page` is a new read: one page of deals plus a total, with the same visibility as the set-based Deals list from fix C. `crm_deal_client_search` returns at most 20 clients by name. `crm_deal_order_fields` can take the ids on the page; the old read of every deal is unchanged. `crm_contact_facets` returns the county and state lists for the filter. `crm_deal_filters` no longer builds the full client list. That list is an empty array. Owners, sources, and statuses are unchanged.

The database file is `supabase/migrations/20261208180000_crm_list_server_page.sql`. A follow-up, `supabase/migrations/20261208230000_crm_list_blank_name.sql`, makes a blank client name and the other empty text sort keys sort last. The lead applies them on TEST after merge. Never on production.

The rollback is `supabase/rollbacks/20261208180000_crm_list_server_page.sql`. It refuses if these reads were edited, puts the old filters back, and drops the new reads. The old filters body is in `docs/specs/crm-list-server-page-before.sql`.

## What this does not change

Who can see a client or a deal. The full-list reads other screens still use. Leads and Companies. The shared checks and the deal permission rules.

## How to test it

Log in on testportal.clatitle.com as an admin.

1. Open CRM, then Clients. The first page of names appears without waiting for every client. The count mentions the full number when there is more than one page.
2. Change records per page, sort a column, and type a search. The page updates. Next shows different people.
3. Check the page box, then choose Select all matching, then Update a field. The confirmation count is the full match, not only the rows you can see.
4. As an admin, Export CSV. The file includes the filtered clients, not only the page.
5. Open Deals. Type a few letters in Client. At most 20 names appear. Pick one. The list narrows to that client.
6. Leave Client blank and open Clients. The list still loads.
7. Open Leads and Companies. They still list records.

When something goes wrong: clear the search and leave every filter on Any. You get the normal first page, not an error code. A salesperson still does not see someone else's deals.
