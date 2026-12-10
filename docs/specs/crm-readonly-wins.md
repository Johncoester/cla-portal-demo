# Read-only CRM access wins over ownership

Janine Santos, Dec 9 2026, 7:02 PM ET: a Processor or Preprocessor with read-only CRM access cannot edit a record even if they are the owner. Read-only wins.

## What the screen does

`canChangeCrmRecord` in `js/data/crm-visibility.js` returns false for a Processor or Preprocessor. Edit, Archive, Close, and Convert stay off. A Sales Person can still change a record they own. An Admin can still change any record.

## What the database does

`private.crm_readonly_guard()` runs before insert, update, or delete on leads, companies, opportunities, and activities. If the signed-in person is not a CRM editor, it refuses with "You have read-only access to the CRM." A repeating task (`crm.spawn`) is still written. Place Order can still add a company with no owner when the person is a Processor and not a Preprocessor.

`private.contacts_crm_guard()` refuses a CRM-field change by someone who is not a CRM editor. The client update policy `crm_clients_change` also requires a CRM editor, on both the old row and the new row. The portal policy that lets a Processor edit a file party is unchanged.

`private.crm_row_guard()` is not replaced. The migration reads its checksum at the start and raises if that checksum is different at the end. It does not look for a particular checksum.

## Database file

`supabase/migrations/20261210040000_crm_readonly_wins.sql`

Rollback: `supabase/rollbacks/20261210040000_crm_readonly_wins.sql`

Not applied on TEST. Never production. Pull request: [PR 604](https://github.com/Johncoester/cla-portal-demo/pull/604).

## Cache stamp

202612091250, above main's 202612091240.
