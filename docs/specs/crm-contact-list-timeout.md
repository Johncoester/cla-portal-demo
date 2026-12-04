# Client page neighbours (CRM-CONTACT-LIST-TIMEOUT)

**Requested by:** the lead, Dec 4 2026. The design in the contact-list notes is approved.

**Tracker:** CRM-CONTACT-LIST-TIMEOUT.

**Status:** In progress. Pull request [541](https://github.com/Johncoester/cla-portal-demo/pull/541). Not merged. Not Live. The database file is not applied on TEST.

## What the user sees

Opening one client no longer waits for every client to load. The previous and next arrows, and "N of M", come from one short read.

If that read is not available yet, or it fails, the client page still opens. The arrows are left off. The page does not say "Not available" because of the arrows.

The Clients list is unchanged. It still loads every client.

## What is stored

Nothing new is stored. No table, index, trigger, or permission rule is added or changed.

`private.crm_contact_rows` builds the same client JSON the list already returned, in one pass. `crm_contact_list` keeps the same arguments and the same JSON. Two new reads are added: `crm_contact_page` (a page of clients plus a total) and `crm_contact_nav` (previous, next, position, and total for one client).

The row builder is not callable from the browser. Only the staff reads may call it. Someone who is not CLA staff still gets "The CRM is for CLA staff only."

## What this does not change

The Clients list, the pickers, the pipeline, templates, saved views, and reports still load the full list. A later change (Phase 2) has to page those. A list of about 110,000 clients is still too large to return all at once.

A lead still loads every lead for its arrows. Company and deal pages are unchanged.

Neighbours are ordered by the lower-case name, then the id. A name with an accent or unusual punctuation can sit beside a different client than the old browser sort.

The database file is `supabase/migrations/20261204120000_crm_contact_list_fast.sql`. The lead applies it on TEST after merge. The rollback is `supabase/rollbacks/20261204120000_crm_contact_list_fast.sql`. It refuses if the functions have been edited, puts the old list back, and drops the five new functions.
