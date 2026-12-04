# Mass update every field (CCB-21)

Janine Santos, Feedback 26 video, confirmed Nov 11 2026. She followed up Dec 2 2026.

Update a field on Leads, Clients, Companies, and Deals lists every editable field, not only Notes and a few picklists. The box matches the field: text, number, date, or a picklist. Email stays off the list, because a mass change of email is not a save of the address on the record. Notes are still appended. A salesperson still changes only records they own. Select all matching and the ticked rows use one bulk save, not one save per row.

Create a task asks who the task is for. The list is the CRM users. On a lead, client, or company the task is assigned to that person. On a deal the task is still a portal task, and it is assigned to the file's Processor. The page says that, and does not ask for a person, because the CRM user list has no file role to put on the order.

A deal mass update does not change street, city, state, ZIP, closing date, purchase price, or loan amount. Those fields belong to the order. Writing them for every matching deal would renumber files, start closing-date task flows, and recalculate commissions. Notes and the lender name can still be updated.

A client's relationship status is saved in relationship status, not in the CRM stage code. Leads offer only the lead status list, and clients offer only the client list. Each choice shows the configured label and saves the stored value. Retired choices are not offered. A custom view uses the same lists as the All list. Role in company and lead source do too, and the save checks those configured lists once.

Last Activity on a long list is read in groups of 150, so each request stays under 8 KB. At most 6 of those requests run at once. A group that fails leaves only those rows blank.

The database file is `20261204030000_crm_mass_update_fields.sql`. It is not applied by the pull request. On local scratch Postgres, as a non-superuser with row security and a row trigger on, one update of 110,000 lead cities took 634 ms. The follow-up file checks role and lead source against the configured lists, once per save. The same 110,000 city update with that body took 846 ms.
