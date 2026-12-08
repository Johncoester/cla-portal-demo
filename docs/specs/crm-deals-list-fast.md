# CRM Deals list database speed (fix C)

**Requested by:** the lead, Dec 7 2026. No tracker row was named.

**Status:** In progress. Not applied on TEST. Not Live. This merges after pull requests 550, 555, and 557. It needs the lead's review before merge because it decides which deals a person sees, even though the answer stays the same.

## What the user sees

The Deals list looks the same. The same deals, in the same order, with the same names, dates, amounts, clients, salespeople, and source of business.

A Sales Person still sees only the deals they are on, not every deal. The old list worked the same way. A processor, a preprocessor, Sales Team, an admin, and a super admin still see the deals in their own demo or real world. A transaction coordinator, an employee, an outside user, and a person whose login is turned off still cannot open the list. A demo account still does not see a real file, and a real account still does not see a demo file.

The Clients list is unchanged.

## What is stored

Nothing new is stored. No table, index, or permission rule is added or changed.

`public.crm_deals` is the read the Deals list already uses. It now reads who is signed in once, then builds every row in one pass. It used to check each deal on its own and look up the clients, the salespeople, and the source again for every deal. Who can see a deal is copied from the shared checks. A later change to those checks does not change this list.

The arguments, the security setting, the search path, and who may call it stay the same. The function also turns off the planner's just-in-time compile for this one read and gives the read 16 MB of working memory, so a long list is not compiled and is not spilled to disk. Those two settings do not change the rows.

## What this does not change

Other screens that open one deal, the deal filters, reports, and the shared checks those screens use. Who can see a deal. The Clients list. Paging. The list still returns every visible deal at once. A shorter page is a later change.

## How to put it back

The database file is `supabase/migrations/20261208020000_crm_deals_list_fast.sql`. The lead applies it on TEST after merge. Never on production.

The rollback is `supabase/rollbacks/20261208020000_crm_deals_list_fast.sql`. It refuses if the list has been edited since this change, then puts the old list back exactly. The old body is saved in `docs/specs/crm-deals-list-fast-before.sql`.
