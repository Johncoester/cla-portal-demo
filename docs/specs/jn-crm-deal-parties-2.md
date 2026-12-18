# Company on an agent's client page

**Requested by:** Janine Santos. Confirmed Dec 2 2026 (Gmail 1a238fe14b72bd88, "Yes, that's it. Yes to all 3"). Tracker: JN-CRM-DEAL-PARTIES-2 (Requests row 550).

**Status:** In progress. Pull request [688](https://github.com/Johncoester/cla-portal-demo/pull/688). No database file. Not Live until someone checks an agent's client page on TEST.

## What the user sees

On CRM Clients, each client row shows Company Name. Opening that client, including an agent such as Marcus or Priya, shows the same company under Company Name.

When the client is tied to a company in CRM Companies, the name is a link to that company. The linked company's name is the one shown. A company that was only typed, with no company record, shows as plain text and is not a link. A client with no company, such as a buyer, has a blank company on the list and a dash on the client page. It does not say null or undefined.

## What is stored

Nothing new is stored. The name comes from the client read that already returns the linked company and the typed company. Opening the list does not look up a company for each row.

## What this does not change

Who can see a client. The Deals list. Saving a company. Part 3 still links a company when a file contact is saved. This page only shows the company that is already on the client.
