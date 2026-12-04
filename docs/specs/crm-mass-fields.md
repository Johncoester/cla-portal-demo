# Mass update every field (CCB-21)

Janine Santos, Feedback 26 video, confirmed Nov 11 2026. She followed up Dec 2 2026.

Update a field on Leads, Clients, Companies, and Deals lists every editable field, not only Notes and a few picklists. The box matches the field: text, number, date, or a picklist. Email stays off the list, because a mass change of email is not a save of the address on the record. Notes are still appended. A salesperson still changes only records they own. Select all matching and the ticked rows use one bulk save, not one save per row.

Create a task asks who the task is for. The list is the CRM users. On a lead, client, or company the task is assigned to that person. On a deal the task is still a portal task, and the chosen person's role is used when it is a file role.

The database file is `20261204020000_crm_mass_update_fields.sql`. It is not applied by the pull request. On local scratch Postgres, one update of 110,000 lead cities took 542 ms.
