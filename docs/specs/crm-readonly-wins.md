# Read-only CRM access wins over ownership

Janine Santos, Dec 9 2026, 7:02 PM ET: a Processor or Preprocessor with read-only CRM access cannot edit a record even if they are the owner. Read-only wins.

## What the screen does

`canChangeCrmRecord` in `js/data/crm-visibility.js` returns false for a Processor or Preprocessor. Edit, Archive, Close, and Convert stay off. A Sales Person can still change a record they own. An Admin can still change any record.

## What the database does

`private.crm_readonly_guard()` runs before insert, update, or delete on leads, companies, opportunities, and activities. If the signed-in person is not a CRM editor, it refuses with "The Processor has read-only access to the CRM." A repeating task (`crm.spawn`) is still written. Place Order can still add a company with no owner when the person is a Processor and not a Preprocessor.

`private.contacts_crm_guard()` refuses a CRM-field change by someone who is not a CRM editor. A file-party edit that does not change CRM fields is unchanged.

`private.crm_row_guard()` is not replaced. Its checksum stays whatever it was when this file runs, so pull request 599 can still require md5 `bf376cb3c0c3a7dba142aa9539ad774b` before its own patch.

## Database file

`supabase/migrations/20261210040000_crm_readonly_wins.sql`

Rollback: `supabase/rollbacks/20261210040000_crm_readonly_wins.sql`

Not applied on TEST. Never production. Pull request: [PR 604](https://github.com/Johncoester/cla-portal-demo/pull/604).

## Cache stamp

202612091230, above main's 202612091200.
