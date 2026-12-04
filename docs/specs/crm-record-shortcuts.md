# CRM record shortcuts

**Requested by:** Janine, CRM Feedback 28 item 3. Confirmed Nov 16 2026. Order updated by Janine on Nov 18 2026, 5:23 PM ET. Feedback 36 (Janine, Nov 20 2026, 12:40 PM ET) moved the module links off this panel and onto the CRM top tabs. Tracker row F36, row 416.

**Status:** In progress. The first panel was pull request [337](https://github.com/Johncoester/cla-portal-demo/pull/337), merged as 3212c332. The order change is pull request [360](https://github.com/Johncoester/cla-portal-demo/pull/360). Call on a deal opened the Calls list in pull request [368](https://github.com/Johncoester/cla-portal-demo/pull/368). Feedback 36 moves the modules to the top tabs. JN-CRM-DEAL-SHORTCUTS-1 (tracker row 546) adds Notes, Open Activities, Closed Activities, and Attachments on a deal. JN-CRM-DEAL-SHORTCUT-COUNTS (tracker row 558) shows a count on every shortcut. Not Live until someone checks a record on TEST. See [ROADMAP.md](../../ROADMAP.md) and [crm-module-tabs.md](crm-module-tabs.md).

## What the user sees

On a Lead, Client, Deal, or Company record, a shortcut panel sits on the left.

The panel lists only that record's own shortcuts, and only when the section is already on the page. The order is Notes, Deals, Open Activities, Closed Activities, Emails, Attachments.

A click moves down the page to that section. Nothing new is loaded.

Every shortcut shows a count in parentheses, including zero: Notes (1), Deals (2), Open Activities (1), Closed Activities (0), Emails (0), Attachments (0). The number is the same one already in that section's heading. Open Activities is tasks, meetings, and calls together. Deals uses the order count already listed on a client or a company ("2 order(s)"). An empty list shows (0). The full number is shown, including past 10. Adding or removing a note, activity, email, or file on the page updates the count. The words in a note are not copied into the shortcut.

On a wide screen the panel stays in view while the record scrolls. On a narrow screen the shortcuts wrap across the top of the record instead of sitting in a side column.

## Which shortcuts each record shows

- **Lead:** Notes, Open Activities, Closed Activities, Emails, and Attachments. A lead has no orders list on the page, so Deals is not on the panel.
- **Client:** Notes, then Deals (the orders already listed for that client), then Open Activities, Closed Activities, Emails, and Attachments. The orders card still says Orders in the portal.
- **Company:** The same list as a client. Deals moves to the orders already listed. The clients at that company stay on the page. They are not a left-panel shortcut.
- **Deal:** Notes, Open Activities, Closed Activities, Emails, and Attachments. There is no Deals shortcut on a deal. Notes, activities, and files are stored on that deal. JN-CRM-DEAL-SHORTCUTS-1, tracker row 546. Janine Santos confirmed this on Dec 2 2026, 3:12 PM ET (Gmail 1a23863b7f0a4777).

The Leads, Clients, Companies, and Deals lists do not get this panel.

Clients, Leads, Companies, Deals, Tasks, Meetings, and Calls are top tabs, not shortcuts on the record. See [crm-module-tabs.md](crm-module-tabs.md).

## What this does not change

A click on a shortcut still only moves down the page. The deal page loads notes, activities, and files once, the same way a client page does. No email is sent. The first database file is `supabase/migrations/20261203013000_crm_deal_related.sql` (on TEST as version 20261203034949). Invited meetings on a deal return that deal's meetings when the caller can see the deal, and an empty list otherwise. Opening a deal reads that one deal, not every deal. That follow-up is `supabase/migrations/20261203050000_crm_deal_page_open.sql` (on TEST as version 20261203044721). A demo account sees only demo deals, and a real account sees only real deals, the same split the deals list already uses. That file is `supabase/migrations/20261203060000_crm_deal_demo_split.sql` (on TEST as version 20261203052536). Adding a note or saving a task updates the list already on the page, and the shortcut count updates with it. It does not reload the deal. That change is pull request [519](https://github.com/Johncoester/cla-portal-demo/pull/519). If the note does not save, the words go back in the box, the list is unchanged, and the count stays where it was. A file on a note, closing a task, a meeting, and an email log still reload the deal, and the shortcut count follows that reload. JN-CRM-DEAL-SHORTCUT-COUNTS (tracker row 558, Janine Santos, Dec 4 2026) is the count on every shortcut. No new database file.
